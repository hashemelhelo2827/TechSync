// The points rule builder: rewards, badges and challenges, full CRUD for staff
// (PLAN.md §4 "Staff", §5 item 8; D-070, D-075). Shapes: docs/api/CONTRACT.md
// "Staff: points rules"; checks and messages mirror
// `client/src/mocks/handlers/staffPoints.js`.
//
// Every change applies from now on: the ledger and `user_badges` keep what they
// gave. What people already hold locks the fields that define it. Each write
// takes the row FOR UPDATE, which also waits for (and blocks) a concurrent
// redemption, badge award or join: their foreign-key insert takes FOR KEY SHARE
// on the same row.

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { BADGE_METRICS, CHALLENGE_METRICS } from './points.service.js';

const ROLES = ['customer', 'technician', 'company'];
const TIERS = ['Bronze', 'Silver', 'Gold', 'Royal'];
const MAX_POINTS = 10_000;

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const clean = (v) => (blank(v) ? null : String(v).trim());
const int = (v) => (typeof v === 'number' ? v : blank(v) ? NaN : Number(v));
const whole = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const iso = (d) => (d instanceof Date ? d.toISOString() : d);
const invalid = (fields) => unprocessable('Check the highlighted fields.', fields);
const checked = (fields, values) => {
  if (Object.keys(fields).length) throw invalid(fields);
  return values;
};

/** Locks one row of `table` for the rest of the transaction, or 404s. */
async function lockRow(db, table, key, id, missing) {
  const { rows } = await db.query(`SELECT * FROM ${table} WHERE ${key} = $1 FOR UPDATE`, [Number(id) || 0]);
  if (!rows[0]) throw notFound(missing);
  return rows[0];
}

const count = async (db, sql, id) => (await db.query(sql, [id])).rows[0].n;

// --- rewards (report §3.12 row 35) ----------------------------------------

async function rewardViews(db, rewards) {
  const { rows } = await db.query(
    `SELECT reward_id, count(*)::int AS redeemed, (count(*) FILTER (WHERE status = 'pending'))::int AS waiting
     FROM redemptions WHERE reward_id = ANY($1) GROUP BY reward_id`,
    [rewards.map((r) => r.reward_id)],
  );
  const of = new Map(rows.map((r) => [r.reward_id, r]));
  return rewards.map((r) => ({ ...r, redeemed: of.get(r.reward_id)?.redeemed ?? 0, waiting: of.get(r.reward_id)?.waiting ?? 0 }));
}

// Once anyone has bought a reward, what it takes off and where it applies are
// fixed: they are the value of rewards people already hold.
async function checkReward(db, body, current) {
  const fields = {};
  const v = {
    name: clean(body.name), point_cost: int(body.point_cost), discount_egp: Number(body.discount_egp),
    applies_to: body.applies_to, stock: int(body.stock),
  };
  if (!v.name) fields.name = 'Give the reward a name.';
  else if (v.name.length > 60) fields.name = 'Keep the name to 60 characters.';
  else if ((await db.query('SELECT 1 FROM rewards WHERE lower(name) = lower($1) AND reward_id <> $2', [v.name, current?.reward_id ?? 0])).rows.length) {
    fields.name = 'Another reward already has this name.';
  }
  if (!whole(v.point_cost, 1, MAX_POINTS)) fields.point_cost = 'Enter whole points from 1 to 10,000.';
  if (!(v.discount_egp > 0 && v.discount_egp <= 100_000) || Math.abs(Math.round(v.discount_egp * 100) - v.discount_egp * 100) >= 1e-6) {
    fields.discount_egp = 'Enter an amount in pounds above 0, with at most two decimals.';
  }
  if (!['services', 'orders', 'payouts'].includes(v.applies_to)) fields.applies_to = 'Pick where it can be used.';
  if (!whole(v.stock, 0, 100_000)) fields.stock = 'Enter a whole number from 0.';
  if (current && (await count(db, 'SELECT count(*)::int AS n FROM redemptions WHERE reward_id = $1', current.reward_id))) {
    if (v.applies_to !== current.applies_to) fields.applies_to = 'People already hold this reward, so where it applies can’t change.';
    if (v.discount_egp !== Number(current.discount_egp)) fields.discount_egp = 'People already hold this reward, so its value can’t change.';
  }
  return checked(fields, v);
}

export async function listRewards() {
  const { rows } = await pool.query('SELECT * FROM rewards ORDER BY applies_to, point_cost, reward_id');
  return { rewards: await rewardViews(pool, rows) };
}

export async function createReward(body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE rewards IN SHARE ROW EXCLUSIVE MODE'); // one name check at a time
    const v = await checkReward(db, body);
    const { rows } = await db.query(
      'INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [v.name, v.point_cost, v.discount_egp, v.applies_to, v.stock],
    );
    return { reward: (await rewardViews(db, rows))[0] };
  });
}

export async function updateReward(id, body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE rewards IN SHARE ROW EXCLUSIVE MODE');
    const current = await lockRow(db, 'rewards', 'reward_id', id, 'There is no reward with that number.');
    const v = await checkReward(db, { ...current, ...body }, current);
    const { rows } = await db.query(
      'UPDATE rewards SET name = $2, point_cost = $3, discount_egp = $4, applies_to = $5, stock = $6 WHERE reward_id = $1 RETURNING *',
      [current.reward_id, v.name, v.point_cost, v.discount_egp, v.applies_to, v.stock],
    );
    return { reward: (await rewardViews(db, rows))[0] };
  });
}

// A reward someone has bought stays, so their redemption keeps pointing at it.
export async function deleteReward(id) {
  return withTransaction(async (db) => {
    const r = await lockRow(db, 'rewards', 'reward_id', id, 'There is no reward with that number.');
    if (await count(db, 'SELECT count(*)::int AS n FROM redemptions WHERE reward_id = $1', r.reward_id)) {
      throw conflict('People have bought this reward, so it can’t be deleted. Set its stock to 0 to stop selling it.');
    }
    await db.query('DELETE FROM rewards WHERE reward_id = $1', [r.reward_id]);
  });
}

// --- badges (report §3.12 row 28) -----------------------------------------

async function badgeViews(db, badges) {
  const { rows } = await db.query(
    'SELECT badge_id, count(*)::int AS n FROM user_badges WHERE badge_id = ANY($1) GROUP BY badge_id',
    [badges.map((b) => b.badge_id)],
  );
  const of = new Map(rows.map((r) => [r.badge_id, r.n]));
  return badges.map((b) => ({ ...b, holders: of.get(b.badge_id) ?? 0 }));
}

const badgeMetrics = () => Object.entries(BADGE_METRICS).map(([metric, roles]) => ({ metric, for: roles }));
const challengeMetrics = () => Object.entries(CHALLENGE_METRICS).map(([metric, roles]) => ({ metric, for: roles }));

async function checkBadge(db, body, current) {
  const fields = {};
  const v = {
    name: clean(body.name), criteria: clean(body.criteria), category: body.category, tier_label: body.tier_label,
    metric: body.metric, threshold: int(body.threshold), points_value: int(body.points_value), icon_url: clean(body.icon_url),
  };
  const other = current?.badge_id ?? 0;
  if (!v.name) fields.name = 'Give the badge a name.';
  else if (v.name.length > 60) fields.name = 'Keep the name to 60 characters.';
  else if ((await db.query('SELECT 1 FROM badges WHERE lower(name) = lower($1) AND badge_id <> $2', [v.name, other])).rows.length) {
    fields.name = 'Another badge already has this name.';
  }
  if (!v.criteria) fields.criteria = 'Say what earns the badge.';
  if (!ROLES.includes(v.category)) fields.category = 'Pick who can earn it.';
  if (!TIERS.includes(v.tier_label)) fields.tier_label = 'Pick a rung.';
  const isExistingManualMetric = current && v.metric === current.metric;
  if (!isExistingManualMetric && !BADGE_METRICS[v.metric]) fields.metric = 'Pick what is counted.';
  else if (!isExistingManualMetric && ROLES.includes(v.category) && !BADGE_METRICS[v.metric].includes(v.category)) fields.metric = 'This count doesn’t apply to that account type.';
  if (!whole(v.threshold, 1, 100_000)) fields.threshold = 'Enter a whole number from 1 to 100,000.';
  else if (v.metric === 'verified' && v.threshold !== 1) fields.threshold = 'Verified badges need a target of 1.';
  if (!whole(v.points_value, 0, MAX_POINTS)) fields.points_value = 'Enter whole points from 0 to 10,000.';
  if (!v.icon_url || !/^\/badges\/[a-z0-9-]+\.svg$/.test(v.icon_url)) fields.icon_url = 'Pick an icon.';
  else if ((await db.query('SELECT 1 FROM badges WHERE icon_url = $1 AND badge_id <> $2', [v.icon_url, other])).rows.length) {
    fields.icon_url = 'Another badge uses this icon.';
  }
  if (current && (await count(db, 'SELECT count(*)::int AS n FROM user_badges WHERE badge_id = $1', current.badge_id))) {
    for (const k of ['category', 'metric', 'threshold']) {
      if (v[k] !== current[k]) fields[k] = 'Someone already holds this badge, so what earns it can’t change.';
    }
  }
  return checked(fields, v);
}

export async function listBadges() {
  const { rows } = await pool.query('SELECT * FROM badges ORDER BY badge_id');
  return { badges: await badgeViews(pool, rows), metrics: badgeMetrics() };
}

// A new badge is checked for everyone the next time their points are read.
export async function createBadge(body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE badges IN SHARE ROW EXCLUSIVE MODE');
    const v = await checkBadge(db, body);
    const { rows } = await db.query(
      `INSERT INTO badges (name, criteria, category, tier_label, metric, threshold, points_value, icon_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [v.name, v.criteria, v.category, v.tier_label, v.metric, v.threshold, v.points_value, v.icon_url],
    );
    return { badge: (await badgeViews(db, rows))[0] };
  });
}

// Holders keep the points they got (`user_badges.points_awarded`).
export async function updateBadge(id, body) {
  return withTransaction(async (db) => {
    await db.query('LOCK TABLE badges IN SHARE ROW EXCLUSIVE MODE');
    const current = await lockRow(db, 'badges', 'badge_id', id, 'There is no badge with that number.');
    const v = await checkBadge(db, { ...current, ...body }, current);
    const { rows } = await db.query(
      `UPDATE badges SET name = $2, criteria = $3, category = $4, tier_label = $5, metric = $6, threshold = $7,
              points_value = $8, icon_url = $9
       WHERE badge_id = $1 RETURNING *`,
      [current.badge_id, v.name, v.criteria, v.category, v.tier_label, v.metric, v.threshold, v.points_value, v.icon_url],
    );
    return { badge: (await badgeViews(db, rows))[0] };
  });
}

export async function deleteBadge(id) {
  return withTransaction(async (db) => {
    const b = await lockRow(db, 'badges', 'badge_id', id, 'There is no badge with that number.');
    const holders = await count(db, 'SELECT count(*)::int AS n FROM user_badges WHERE badge_id = $1', b.badge_id);
    if (holders) throw conflict(`${holders} ${holders === 1 ? 'account holds' : 'accounts hold'} this badge, so it can’t be deleted.`);
    await db.query('DELETE FROM badges WHERE badge_id = $1', [b.badge_id]);
  });
}

// --- challenges (report §3.12 rows 33-34) ---------------------------------

async function challengeViews(db, challenges) {
  const { rows } = await db.query(
    `SELECT challenge_id, count(*)::int AS joined, (count(*) FILTER (WHERE completed_at IS NOT NULL))::int AS completed
     FROM user_challenges WHERE challenge_id = ANY($1) GROUP BY challenge_id`,
    [challenges.map((c) => c.challenge_id)],
  );
  const of = new Map(rows.map((r) => [r.challenge_id, r]));
  const now = new Date().toISOString();
  return challenges.map((c) => ({
    ...c,
    state: now < iso(c.starts_at) ? 'upcoming' : now > iso(c.ends_at) ? 'ended' : 'running',
    joined: of.get(c.challenge_id)?.joined ?? 0,
    completed: of.get(c.challenge_id)?.completed ?? 0,
    open_to: CHALLENGE_METRICS[c.metric] ?? [],
  }));
}

// The form sends days (YYYY-MM-DD): a challenge runs from the start of its first day to the end of its last.
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d ?? '');
const dayStart = (d) => (isDay(d) ? `${d}T00:00:00.000Z` : null);
const dayEnd = (d) => (isDay(d) ? `${d}T23:59:59.999Z` : null);

async function checkChallenge(db, body, current) {
  const fields = {};
  const v = {
    title: clean(body.title), metric: body.metric, target_value: int(body.target_value), reward_points: int(body.reward_points),
    starts_at: dayStart(body.starts_at), ends_at: dayEnd(body.ends_at),
  };
  if (!v.title) fields.title = 'Give the challenge a title.';
  else if (v.title.length > 60) fields.title = 'Keep the title to 60 characters.';
  if (!CHALLENGE_METRICS[v.metric]) fields.metric = 'Pick what is counted.';
  if (!whole(v.target_value, 1, 10_000)) fields.target_value = 'Enter a whole number from 1 to 10,000.';
  if (!whole(v.reward_points, 1, MAX_POINTS)) fields.reward_points = 'Enter whole points from 1 to 10,000.';
  if (!v.starts_at) fields.starts_at = 'Pick the first day.';
  if (!v.ends_at) fields.ends_at = 'Pick the last day.';
  else if (v.starts_at && v.ends_at < v.starts_at) fields.ends_at = 'The last day can’t come before the first.';
  if (current && (await count(db, 'SELECT count(*)::int AS n FROM user_challenges WHERE challenge_id = $1', current.challenge_id))) {
    // people are working towards it: the goal and the start stay as they joined it
    for (const k of ['metric', 'target_value', 'starts_at']) {
      const same = k === 'starts_at'
        ? String(v[k] ?? '').slice(0, 10) === String(iso(current[k]) ?? '').slice(0, 10)
        : v[k] === current[k];
      if (!same) fields[k] = 'People have joined, so this can’t change.';
    }
  }
  return checked(fields, v);
}

export async function listChallenges() {
  const { rows } = await pool.query('SELECT * FROM challenges ORDER BY starts_at DESC, challenge_id');
  return { challenges: await challengeViews(pool, rows), metrics: challengeMetrics() };
}

export async function createChallenge(body) {
  return withTransaction(async (db) => {
    const v = await checkChallenge(db, body);
    const { rows } = await db.query(
      `INSERT INTO challenges (title, metric, target_value, reward_points, starts_at, ends_at)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [v.title, v.metric, v.target_value, v.reward_points, v.starts_at, v.ends_at],
    );
    return { challenge: (await challengeViews(db, rows))[0] };
  });
}

// Once anyone has joined, only the title, the last day and the reward can change.
export async function updateChallenge(id, body) {
  return withTransaction(async (db) => {
    const current = await lockRow(db, 'challenges', 'challenge_id', id, 'There is no challenge with that number.');
    const merged = {
      ...current,
      starts_at: iso(current.starts_at)?.slice(0, 10),
      ends_at: iso(current.ends_at)?.slice(0, 10),
      ...body,
    };
    const v = await checkChallenge(db, merged, current);
    const { rows } = await db.query(
      `UPDATE challenges SET title = $2, metric = $3, target_value = $4, reward_points = $5, starts_at = $6, ends_at = $7
       WHERE challenge_id = $1 RETURNING *`,
      [current.challenge_id, v.title, v.metric, v.target_value, v.reward_points, v.starts_at, v.ends_at],
    );
    return { challenge: (await challengeViews(db, rows))[0] };
  });
}

export async function deleteChallenge(id) {
  return withTransaction(async (db) => {
    const c = await lockRow(db, 'challenges', 'challenge_id', id, 'There is no challenge with that number.');
    const joined = await count(db, 'SELECT count(*)::int AS n FROM user_challenges WHERE challenge_id = $1', c.challenge_id);
    if (joined) throw conflict(`${joined} ${joined === 1 ? 'account has' : 'accounts have'} joined this challenge, so it can’t be deleted.`);
    await db.query('DELETE FROM challenges WHERE challenge_id = $1', [c.challenge_id]);
  });
}
