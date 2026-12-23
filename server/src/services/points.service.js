// Royal Points, badges, the leaderboard, challenges and rewards (PLAN.md §5,
// docs/api/CONTRACT.md "Points and badges"; D-068, D-069, D-075, D-076).
//
// `sp_award_points` is the engine: it pays finished challenges and grants every
// badge the account qualifies for. Each endpoint here runs it first, inside the
// same transaction as its read, and reports what that run granted as
// `earned_now` (badge ids) and `paid_now` (challenges) — the fake API's lazy
// grant-on-read, with the grant done by the procedure (D-094).

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, forbidden, notFound, unprocessable } from '../utils/errors.js';

export const EARNERS = ['customer', 'technician', 'company'];

/** Who each challenge metric is for: `challenges` has no audience column (Q-011, D-075). */
export const CHALLENGE_METRICS = {
  jobs_completed: ['technician'],
  reviews_written: ['customer', 'technician', 'company'],
  orders_delivered: ['customer', 'technician'],
  orders_fulfilled: ['company'],
};

/**
 * The metrics a staff-made badge can count, and who each applies to (D-068,
 * Q-010). The three without data (on-time, 24-hour dispatch, partner rating)
 * are left out: only staff grant those badges.
 */
export const BADGE_METRICS = {
  first_completion: ['customer'],
  jobs_completed: ['customer', 'technician'],
  reviews_written: ['customer', 'technician', 'company'],
  assets_serviced: ['customer'],
  jobs_paid: ['customer'],
  lifetime_points: ['customer', 'technician', 'company'],
  verified: ['technician', 'company'],
  service_categories: ['technician'],
  five_star_streak: ['technician'],
  active_listings: ['company'],
  orders_fulfilled: ['company'],
};

/** Which accounts can use a reward of each kind (D-075, D-076, D-078). */
export const USABLE_BY = { services: ['customer'], orders: ['technician', 'customer'], payouts: ['company'] };

const TECHNICIAN_OF = `coalesce(
  (SELECT technician_id FROM bids WHERE request_id = r.service_request_id AND status = 'accepted'),
  (SELECT ts.technician_id FROM technician_slots ts WHERE ts.slot_id = r.slot_id))`;

export function requireEarner(user) {
  if (!EARNERS.includes(user.user_type)) {
    throw forbidden('Points are for customer, technician and company accounts.');
  }
}

/** Run the engine for one account and say what it granted. */
async function refresh(db, userId) {
  await db.query('SELECT pg_advisory_xact_lock(7001, $1)', [userId]);
  const { rows: before } = await db.query('SELECT badge_id FROM user_badges WHERE user_id = $1', [userId]);
  const { rows: open } = await db.query(
    'SELECT challenge_id FROM user_challenges WHERE user_id = $1 AND completed_at IS NULL',
    [userId],
  );
  await db.query('SELECT sp_award_points($1, $2, NULL, NULL)', [userId, 'points_read']);
  const held = new Set(before.map((b) => b.badge_id));
  const { rows: after } = await db.query(
    'SELECT badge_id FROM user_badges WHERE user_id = $1 ORDER BY badge_id',
    [userId],
  );
  const { rows: paid } = await db.query(
    `SELECT c.challenge_id, c.title, c.reward_points
     FROM user_challenges uc JOIN challenges c ON c.challenge_id = uc.challenge_id
     WHERE uc.user_id = $1 AND uc.completed_at IS NOT NULL AND uc.challenge_id = ANY($2)
     ORDER BY c.challenge_id`,
    [userId, open.map((c) => c.challenge_id)],
  );
  return { earnedNow: after.map((b) => b.badge_id).filter((id) => !held.has(id)), paidNow: paid };
}

async function tiersOf(db) {
  const { rows } = await db.query('SELECT * FROM tiers ORDER BY min_lifetime_points');
  return rows;
}

const tierFor = (tiers, lifetime) => tiers.filter((t) => lifetime >= t.min_lifetime_points).at(-1) ?? tiers[0] ?? null;

async function totals(db, userId) {
  const { rows } = await db.query(
    `SELECT coalesce(sum(delta), 0)::int AS balance,
            coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::int AS lifetime
     FROM points_ledger WHERE user_id = $1`,
    [userId],
  );
  return rows[0];
}

// --- GET /me/points, GET /me/badges ---------------------------------------

export async function myPoints(user) {
  requireEarner(user);
  return withTransaction(async (db) => {
    const { earnedNow, paidNow } = await refresh(db, user.user_id);
    const { balance, lifetime } = await totals(db, user.user_id);
    const tiers = await tiersOf(db);
    const i = tiers.findLastIndex((t) => lifetime >= t.min_lifetime_points);
    const { rows: ledger } = await db.query(
      `SELECT ledger_id, delta, reason, source_type, source_id, created_at
       FROM points_ledger WHERE user_id = $1 ORDER BY created_at DESC, ledger_id DESC`,
      [user.user_id],
    );
    return {
      earned_now: earnedNow,
      paid_now: paidNow,
      balance,
      lifetime,
      tier: tiers[i] ?? null,
      next_tier: tiers[i + 1] ?? null,
      tiers,
      ledger,
    };
  });
}

/** The account's value of every badge metric; null where nothing measures it (D-075). */
async function metricValues(db, user) {
  const id = user.user_id;
  const one = async (sql) => Number((await db.query(sql, [id])).rows[0].n);
  const jobsCompleted =
    user.user_type === 'customer'
      ? await one("SELECT count(*) AS n FROM service_requests WHERE customer_id = $1 AND status = 'completed'")
      : user.user_type === 'technician'
        ? await one(`SELECT count(*) AS n FROM service_requests r WHERE r.status = 'completed' AND ${TECHNICIAN_OF} = $1`)
        : 0;
  const { rows: ratings } = await db.query(
    'SELECT rating FROM reviews WHERE technician_id = $1 ORDER BY review_date DESC, review_id DESC',
    [id],
  );
  const broken = ratings.findIndex((r) => r.rating < 5);
  return {
    first_completion: await one(
      `SELECT (SELECT count(*) FROM service_requests WHERE customer_id = $1 AND status = 'completed')
            + (SELECT count(*) FROM orders WHERE placed_by_user_id = $1 AND status = 'delivered') AS n`,
    ),
    jobs_completed: jobsCompleted,
    reviews_written: await one('SELECT count(*) AS n FROM reviews WHERE reviewer_id = $1'),
    assets_serviced: await one(
      'SELECT count(*) AS n FROM assets WHERE owner_customer_id = $1',
    ),
    jobs_paid: await one(
      "SELECT count(*) AS n FROM payments WHERE payer_user_id = $1 AND service_request_id IS NOT NULL AND status = 'released'",
    ),
    lifetime_points: await one('SELECT coalesce(sum(delta) FILTER (WHERE delta > 0), 0) AS n FROM points_ledger WHERE user_id = $1'),
    verified: user.is_verified ? 1 : 0,
    on_time_percent: null,
    service_categories: await one(
      `SELECT count(DISTINCT s.category_id) AS n FROM service_requests r JOIN services s ON s.service_id = r.service_id
       WHERE r.status = 'completed' AND ${TECHNICIAN_OF} = $1`,
    ),
    five_star_streak: broken === -1 ? ratings.length : broken,
    dispatch_24h_percent: null,
    active_listings: await one('SELECT count(*) AS n FROM company_parts WHERE company_id = $1 AND is_listed'),
    orders_fulfilled: await one("SELECT count(*) AS n FROM orders WHERE company_id = $1 AND status = 'delivered'"),
    partner_rating: null,
  };
}

export async function myBadges(user) {
  requireEarner(user);
  return withTransaction(async (db) => {
    const { earnedNow } = await refresh(db, user.user_id);
    const { rows: fresh } = await db.query('SELECT is_verified FROM users WHERE user_id = $1', [user.user_id]);
    const values = await metricValues(db, { ...user, is_verified: fresh[0].is_verified });
    const { rows } = await db.query(
      `SELECT b.*, ub.earned_date, ub.points_awarded
       FROM badges b
       LEFT JOIN user_badges ub ON ub.badge_id = b.badge_id AND ub.user_id = $2
       WHERE b.category = $1 ORDER BY b.badge_id`,
      [user.user_type, user.user_id],
    );
    const badges = rows.map(({ earned_date, points_awarded, ...b }) => ({
      ...b,
      earned: earned_date ? { earned_date: isoDate(earned_date), points_awarded } : null,
      progress: values[b.metric] ?? null,
    }));
    return { badges, earned_now: earnedNow };
  });
}

// `user_badges.earned_date` is a date; send the day, as the fake API does.
const isoDate = (d) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d);

// --- GET /leaderboard (PLAN.md §5 item 8) ---------------------------------

export async function leaderboard(user, query) {
  requireEarner(user);
  const period = query.period === 'all' ? 'all' : 'month';
  const role = query.role || user.user_type;
  if (!EARNERS.includes(role)) {
    throw unprocessable('Pick customers, technicians or companies.', { role: 'Pick customers, technicians or companies.' });
  }
  const governorate = query.governorate || null;
  const from = period === 'month' ? new Date(Date.now() - 30 * 86_400_000) : null;

  return withTransaction(async (db) => {
    await refresh(db, user.user_id);
    const tiers = await tiersOf(db);
    const { rows } = await db.query(
      `SELECT u.user_id, u.user_type, u.first_name, u.last_name, u.address_governorate,
              sum(l.delta) FILTER (WHERE l.delta > 0 AND ($3::timestamptz IS NULL OR l.created_at >= $3))::int AS points,
              coalesce(sum(l.delta) FILTER (WHERE l.delta > 0), 0)::int AS lifetime
       FROM users u JOIN points_ledger l ON l.user_id = u.user_id
       WHERE u.user_type = $1 AND u.is_active AND ($2::text IS NULL OR u.address_governorate = $2)
       GROUP BY u.user_id
       HAVING coalesce(sum(l.delta) FILTER (WHERE l.delta > 0 AND ($3::timestamptz IS NULL OR l.created_at >= $3)), 0) > 0
       ORDER BY points DESC, u.user_id`,
      [role, governorate, from],
    );
    const names = await companyNames(db, rows.map((r) => r.user_id));
    // Competition ranking: equal points share a rank and the next one skips (1, 2, 2, 4).
    const ranked = rows.map((r) => ({
      rank: rows.findIndex((x) => x.points === r.points) + 1,
      user: {
        user_id: r.user_id,
        user_type: r.user_type,
        first_name: r.first_name,
        last_name: r.last_name,
        company_name: names.get(r.user_id) ?? null,
        address_governorate: r.address_governorate,
      },
      points: r.points,
      tier: tierFor(tiers, r.lifetime)?.tier_name ?? null,
    }));
    const { rows: govs } = await db.query(
      `SELECT DISTINCT address_governorate AS g FROM users
       WHERE user_type = $1 AND is_active AND address_governorate IS NOT NULL ORDER BY 1`,
      [role],
    );
    return {
      period,
      role,
      governorate,
      from: from ? from.toISOString() : null,
      governorates: govs.map((g) => g.g),
      rows: ranked,
      me: ranked.find((r) => r.user.user_id === user.user_id) ?? null,
    };
  });
}

async function companyNames(db, ids) {
  const { rows } = await db.query('SELECT user_id, company_name FROM companies WHERE user_id = ANY($1)', [ids]);
  return new Map(rows.map((r) => [r.user_id, r.company_name]));
}

// --- challenges (PLAN.md §5 item 6) ---------------------------------------

const STATE_ORDER = { running: 0, upcoming: 1, ended: 2 };

function challengeView(c, joined, now = new Date()) {
  return {
    ...c,
    state: now < c.starts_at ? 'upcoming' : now > c.ends_at ? 'ended' : 'running',
    joined: joined ? { progress: joined.progress, joined_at: joined.joined_at, completed_at: joined.completed_at } : null,
  };
}

const metricsFor = (userType) => Object.keys(CHALLENGE_METRICS).filter((m) => CHALLENGE_METRICS[m].includes(userType));

export async function listChallenges(user) {
  requireEarner(user);
  return withTransaction(async (db) => {
    const { paidNow } = await refresh(db, user.user_id);
    const { rows } = await db.query('SELECT * FROM challenges WHERE metric = ANY($1)', [metricsFor(user.user_type)]);
    const { rows: mine } = await db.query('SELECT * FROM user_challenges WHERE user_id = $1', [user.user_id]);
    const joinedBy = new Map(mine.map((uc) => [uc.challenge_id, uc]));
    const now = new Date();
    const challenges = rows
      .map((c) => challengeView(c, joinedBy.get(c.challenge_id), now))
      .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.ends_at - b.ends_at || a.challenge_id - b.challenge_id);
    return { challenges, paid_now: paidNow.map((c) => c.challenge_id) };
  });
}

export async function joinChallenge(user, challengeId) {
  requireEarner(user);
  return withTransaction(async (db) => {
    const { rows } = await db.query('SELECT * FROM challenges WHERE challenge_id = $1', [Number(challengeId) || 0]);
    const c = rows[0];
    if (!c || !(CHALLENGE_METRICS[c.metric] ?? []).includes(user.user_type)) {
      throw notFound('There is no challenge with that number for your account.');
    }
    const now = new Date();
    if (now > c.ends_at) throw unprocessable('This challenge has ended.');
    const { rows: inserted } = await db.query(
      `INSERT INTO user_challenges (user_id, challenge_id) VALUES ($1, $2)
       ON CONFLICT (user_id, challenge_id) DO NOTHING RETURNING *`,
      [user.user_id, c.challenge_id],
    );
    if (!inserted[0]) throw conflict('You have already joined this challenge.');
    return { challenge: challengeView(c, inserted[0], now) };
  });
}

// --- rewards (D-075, D-076, D-078) ----------------------------------------

async function redemptionViews(db, where, params) {
  const { rows } = await db.query(
    `SELECT r.*, to_jsonb(w) AS reward,
            CASE WHEN p.payment_id IS NULL THEN NULL ELSE jsonb_build_object(
              'payment_id', p.payment_id, 'order_id', p.order_id,
              'service_request_id', p.service_request_id, 'amount', p.amount) END AS payment
     FROM redemptions r
     JOIN rewards w ON w.reward_id = r.reward_id
     LEFT JOIN payments p ON p.payment_id = r.payment_id
     WHERE ${where}
     ORDER BY r.redeemed_at DESC, r.redemption_id DESC`,
    params,
  );
  return rows;
}

export async function listRewards(user) {
  requireEarner(user);
  const kinds = Object.keys(USABLE_BY).filter((k) => USABLE_BY[k].includes(user.user_type));
  return withTransaction(async (db) => {
    await refresh(db, user.user_id);
    const { balance } = await totals(db, user.user_id);
    const { rows: rewards } = await db.query(
      'SELECT * FROM rewards WHERE applies_to = ANY($1) ORDER BY point_cost, reward_id',
      [kinds],
    );
    return { balance, rewards, redemptions: await redemptionViews(db, 'r.user_id = $1', [user.user_id]) };
  });
}

const NOT_YOURS = {
  services: 'Only customers pay for services, so only they can use this reward.',
  orders: 'Only technicians and customers order parts, so only they can use this reward.',
  payouts: 'Only companies are paid out, so only they can use this reward.',
};

export async function redeem(user, rewardId) {
  requireEarner(user);
  return withTransaction(async (db) => {
    const { rows } = await db.query('SELECT * FROM rewards WHERE reward_id = $1 FOR UPDATE', [Number(rewardId) || 0]);
    const reward = rows[0];
    if (!reward) throw notFound('There is no reward with that number.');
    if (!USABLE_BY[reward.applies_to].includes(user.user_type)) throw forbidden(NOT_YOURS[reward.applies_to]);
    if (reward.stock < 1) throw conflict('This reward has run out.');
    // One spender at a time per account, so two redeems cannot both pass the balance check.
    await db.query('SELECT pg_advisory_xact_lock($1)', [user.user_id]);
    await refresh(db, user.user_id);
    const { balance } = await totals(db, user.user_id);
    if (balance < reward.point_cost) {
      throw unprocessable(`You need ${reward.point_cost - balance} more points for this reward.`);
    }
    const { rows: made } = await db.query(
      'INSERT INTO redemptions (user_id, reward_id) VALUES ($1, $2) RETURNING redemption_id',
      [user.user_id, reward.reward_id],
    );
    const redemptionId = made[0].redemption_id;
    await db.query(
      `INSERT INTO points_ledger (user_id, delta, reason, rule_id, source_type, source_id)
       VALUES ($1, $2, $3, NULL, 'redemptions', $4)`,
      [user.user_id, -reward.point_cost, `Reward: ${reward.name}`, redemptionId],
    );
    await db.query('UPDATE rewards SET stock = stock - 1 WHERE reward_id = $1', [reward.reward_id]);
    const [redemption] = await redemptionViews(db, 'r.redemption_id = $1', [redemptionId]);
    return { redemption, balance: balance - reward.point_cost };
  });
}
