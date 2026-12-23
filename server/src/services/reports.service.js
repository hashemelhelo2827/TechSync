// The reports page (Admin functionalities 3 and 4; PLAN.md §3.3;
// docs/api/CONTRACT.md "Reports"). Every report reads one `v_rep_*` view of
// migration 019. Managerial views hold one aggregate row per UTC day, so a
// report keeps the days in `?from=`..`?to=` and folds them together in SQL
// (D-092); detailed views are one row per line. Shapes, rounding and order
// follow `client/src/mocks/handlers/reports.js`.

import { pool } from '../db/pool.js';
import { notFound, unprocessable } from '../utils/errors.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
// A real calendar day: `Date` rolls 2026-02-30 over to 2 March, which Postgres
// then refuses (D-103), so the day must come back unchanged.
const isDay = (v) => typeof v === 'string' && DAY.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** `{ from, to }` as dates or null; 422 for anything that is not a day. */
export function rangeOf(query) {
  const fields = {};
  const out = {};
  for (const key of ['from', 'to']) {
    const value = query[key];
    if (value === undefined || value === '') out[key] = null;
    else if (isDay(value)) out[key] = value;
    else fields[key] = 'Use a day as YYYY-MM-DD.';
  }
  if (Object.keys(fields).length) throw unprocessable('Check the dates.', fields);
  return out;
}

const IN_RANGE = '($1::date IS NULL OR day >= $1::date) AND ($2::date IS NULL OR day <= $2::date)';

const round = (v, places = 2) => (v === null || v === undefined ? null : Math.round(Number(v) * 10 ** places) / 10 ** places);
const stats = (count, sum, min, max) => ({
  count,
  sum: count ? round(sum) : 0,
  min: count ? round(min) : null,
  max: count ? round(max) : null,
  avg: count ? round(Number(sum) / count) : null,
});

async function rows(sql, range, extra = []) {
  return (await pool.query(sql, [range.from, range.to, ...extra])).rows;
}

// --- managerial -----------------------------------------------------------

async function revenue(range) {
  const [all] = await rows(
    `SELECT coalesce(sum(payments), 0)::int AS n, coalesce(sum(total), 0) AS s, min(min_amount) AS lo, max(max_amount) AS hi,
            coalesce(sum(total) FILTER (WHERE kind = 'services'), 0) AS services_sum,
            coalesce(sum(total) FILTER (WHERE kind = 'parts'), 0) AS parts_sum
     FROM v_rep_revenue WHERE ${IN_RANGE}`,
    range,
  );
  const months = await rows(
    `SELECT month, sum(payments)::int AS count, sum(total) AS sum
     FROM v_rep_revenue WHERE ${IN_RANGE} GROUP BY month ORDER BY month`,
    range,
  );
  return {
    ...stats(all.n, all.s, all.lo, all.hi),
    services_sum: round(all.services_sum),
    parts_sum: round(all.parts_sum),
    months: months.map((m) => ({ month: m.month, count: m.count, sum: round(m.sum) })),
  };
}

const REQUEST_STATUSES = ['open', 'assigned', 'in_progress', 'completed', 'cancelled'];

async function jobs(range) {
  const byStatus = await rows(
    `SELECT status, sum(requests)::int AS count FROM v_rep_jobs WHERE ${IN_RANGE} GROUP BY status`,
    range,
  );
  const [h] = await rows(
    `SELECT coalesce(sum(completed_jobs), 0)::int AS n, sum(sum_hours) AS s, min(min_hours) AS lo, max(max_hours) AS hi
     FROM v_rep_jobs WHERE ${IN_RANGE}`,
    range,
  );
  const count = new Map(byStatus.map((r) => [r.status, r.count]));
  return {
    total: byStatus.reduce((s, r) => s + r.count, 0),
    by_status: REQUEST_STATUSES.map((status) => ({ status, count: count.get(status) ?? 0 })),
    completed: h.n,
    completion_hours: {
      min: h.n ? round(h.lo, 1) : null,
      max: h.n ? round(h.hi, 1) : null,
      avg: h.n ? round(Number(h.s) / h.n, 1) : null,
    },
  };
}

async function ratings(range) {
  const [all] = await rows(
    `SELECT coalesce(sum(reviews), 0)::int AS n, coalesce(sum(sum_rating), 0) AS s, min(min_rating) AS lo, max(max_rating) AS hi
     FROM v_rep_ratings WHERE ${IN_RANGE}`,
    range,
  );
  const techs = await rows(
    `SELECT technician_id, technician_name AS name, sum(reviews)::int AS reviews,
            sum(sum_rating)::numeric / sum(reviews) AS avg, min(min_rating) AS min, max(max_rating) AS max
     FROM v_rep_ratings WHERE ${IN_RANGE} AND technician_id IS NOT NULL
     GROUP BY technician_id, technician_name
     ORDER BY avg DESC, technician_id`,
    range,
  );
  return {
    ...stats(all.n, all.s, all.lo, all.hi),
    technicians: techs.map((t) => ({ ...t, avg: round(t.avg) })),
  };
}

async function bids(range) {
  const per = await rows(
    `SELECT service_request_id, service, bids, accepted, sum_price, min_price, max_price
     FROM v_rep_bids WHERE ${IN_RANGE} ORDER BY service_request_id`,
    range,
  );
  const n = per.reduce((s, r) => s + r.bids, 0);
  const accepted = per.reduce((s, r) => s + r.accepted, 0);
  const sum = per.reduce((s, r) => s + Number(r.sum_price), 0);
  return {
    bids: n,
    requests_with_bids: per.length,
    avg_per_request: per.length ? round(n / per.length, 1) : null,
    price: stats(n, sum, n ? Math.min(...per.map((r) => r.min_price)) : null, n ? Math.max(...per.map((r) => r.max_price)) : null),
    accepted,
    acceptance_rate: n ? round(accepted / n, 3) : null,
    per_request: per.map((r) => ({
      service_request_id: r.service_request_id,
      service: r.service,
      bids: r.bids,
      avg_price: round(Number(r.sum_price) / r.bids),
      min_price: r.min_price,
    })),
  };
}

const USER_TYPES = ['customer', 'technician', 'company', 'staff'];

async function users(range) {
  const [all] = await rows(
    `SELECT coalesce(sum(users), 0)::int AS total,
            coalesce(sum(users) FILTER (WHERE is_verified), 0)::int AS verified,
            coalesce(sum(users) FILTER (WHERE is_active), 0)::int AS active
     FROM v_rep_users WHERE ${IN_RANGE}`,
    range,
  );
  const byType = await rows(`SELECT user_type, sum(users)::int AS count FROM v_rep_users WHERE ${IN_RANGE} GROUP BY user_type`, range);
  const byGov = await rows(
    `SELECT governorate, sum(users)::int AS count FROM v_rep_users WHERE ${IN_RANGE}
     GROUP BY governorate ORDER BY count DESC, governorate`,
    range,
  );
  const typeCount = new Map(byType.map((r) => [r.user_type, r.count]));
  return {
    ...all,
    by_type: USER_TYPES.map((user_type) => ({ user_type, count: typeCount.get(user_type) ?? 0 })),
    by_governorate: byGov,
  };
}

const PAYMENT_STATUSES = ['pending', 'held', 'released', 'refunded'];

async function escrow(range) {
  const byStatus = await rows(
    `SELECT status, sum(payments)::int AS n, sum(total) AS s, min(min_amount) AS lo, max(max_amount) AS hi
     FROM v_rep_escrow WHERE status IS NOT NULL AND ${IN_RANGE} GROUP BY status`,
    range,
  );
  const [d] = await rows(
    `SELECT coalesce(sum(disputes), 0)::int AS disputes, coalesce(sum(open_disputes), 0)::int AS open_disputes
     FROM v_rep_escrow WHERE status IS NULL AND (day IS NULL OR (${IN_RANGE}))`,
    range,
  );
  const of = new Map(byStatus.map((r) => [r.status, r]));
  return {
    by_status: PAYMENT_STATUSES.map((status) => {
      const r = of.get(status);
      return { status, ...(r ? stats(r.n, r.s, r.lo, r.hi) : stats(0, 0, null, null)) };
    }),
    ...d,
  };
}

const SOURCES = ['user_badges', 'user_challenges', 'redemptions'];
const EARNER_TYPES = ['customer', 'technician', 'company'];

async function points(range) {
  const [all] = await rows(
    `SELECT coalesce(sum(issued), 0)::int AS issued, coalesce(sum(spent), 0)::int AS spent,
            coalesce(sum(entries), 0)::int AS entries, count(DISTINCT user_id)::int AS users
     FROM v_rep_points WHERE ${IN_RANGE}`,
    range,
  );
  const perUser = await rows(
    `SELECT user_id, name, user_type, sum(net)::int AS points
     FROM v_rep_points WHERE ${IN_RANGE} GROUP BY user_id, name, user_type
     ORDER BY points DESC, user_id`,
    range,
  );
  const bySource = await rows(
    `SELECT source_type, sum(entries)::int AS count, sum(net)::int AS points
     FROM v_rep_points WHERE ${IN_RANGE} GROUP BY source_type`,
    range,
  );
  const byRole = await rows(`SELECT user_type, sum(net)::int AS points FROM v_rep_points WHERE ${IN_RANGE} GROUP BY user_type`, range);
  const { rows: everyone } = await pool.query('SELECT count(*)::int AS n FROM users');
  const source = new Map(bySource.map((r) => [r.source_type, r]));
  const role = new Map(byRole.map((r) => [r.user_type, r.points]));
  return {
    ...all,
    all_users: everyone[0].n,
    avg_per_user: perUser.length ? round(perUser.reduce((s, u) => s + u.points, 0) / perUser.length, 1) : null,
    by_source: SOURCES.filter((s) => source.has(s)).map((s) => ({ source_type: s, count: source.get(s).count, points: source.get(s).points })),
    by_role: EARNER_TYPES.map((user_type) => ({ user_type, points: role.get(user_type) ?? 0 })),
    top: perUser.slice(0, 5),
  };
}

async function tiers(range) {
  const ladder = (await pool.query('SELECT tier_name, min_lifetime_points FROM tiers ORDER BY min_lifetime_points')).rows;
  const lifetimes = await rows(
    `SELECT user_id, sum(awarded)::int AS lifetime FROM v_rep_tiers WHERE ${IN_RANGE} GROUP BY user_id`,
    range,
  );
  const values = lifetimes.map((l) => l.lifetime);
  const tierOf = (pts) => ladder.filter((t) => pts >= t.min_lifetime_points).at(-1)?.tier_name;
  const sum = values.reduce((s, v) => s + v, 0);
  return {
    users: values.length,
    lifetime: stats(values.length, sum, values.length ? Math.min(...values) : null, values.length ? Math.max(...values) : null),
    by_tier: ladder.map((t) => {
      const pts = values.filter((v) => tierOf(v) === t.tier_name);
      return {
        tier_name: t.tier_name,
        min_lifetime_points: t.min_lifetime_points,
        users: pts.length,
        avg_lifetime: pts.length ? round(pts.reduce((s, v) => s + v, 0) / pts.length, 1) : null,
      };
    }),
  };
}

const MANAGERIAL = { revenue, jobs, ratings, bids, users, escrow, points, tiers };

// --- detailed -------------------------------------------------------------

const DETAILED = {
  order_lines: {
    sql: `SELECT order_id, order_date, status, company, part, qty, unit_price_at_order, line_total
          FROM v_rep_order_lines WHERE ${IN_RANGE} ORDER BY order_id, part`,
    groups: { company: 'company', part: 'part', status: 'status' },
    measure: 'line_total',
  },
  service_jobs: {
    sql: `SELECT service_request_id, created_at, customer, technician, service, category, governorate, status, amount
          FROM v_rep_service_jobs WHERE ${IN_RANGE} ORDER BY service_request_id`,
    groups: { category: 'category', governorate: 'governorate', status: 'status', technician: 'technician' },
    measure: 'amount',
  },
  points_ledger: {
    sql: `SELECT ledger_id, created_at, "user", user_type, delta, reason, source_type, source_id, balance
          FROM v_rep_points_ledger WHERE ${IN_RANGE} ORDER BY ledger_id`,
    groups: { user: 'user', source: 'source_type' },
    measure: 'delta',
  },
};

function grouped(list, column, measure) {
  const keyOf = (r) => r[column] ?? 'None';
  const keys = [...new Set(list.map(keyOf))];
  return keys.map((group) => {
    const members = list.filter((r) => keyOf(r) === group);
    const values = members.map((r) => r[measure]).filter((v) => v !== null).map(Number);
    const sum = values.reduce((s, v) => s + v, 0);
    return {
      group,
      rows: members.length,
      ...stats(values.length, sum, values.length ? Math.min(...values) : null, values.length ? Math.max(...values) : null),
    };
  });
}

export async function managerial(key, query) {
  const report = MANAGERIAL[key];
  if (!Object.hasOwn(MANAGERIAL, key)) throw notFound('There is no report with that name.');
  return report(rangeOf(query));
}

export async function detailed(key, query) {
  if (!Object.hasOwn(DETAILED, key)) throw notFound('There is no report with that name.');
  const report = DETAILED[key];
  const list = await rows(report.sql, rangeOf(query));
  const by = query.group_by;
  if (!by) return { rows: list };
  if (!Object.hasOwn(report.groups, by)) {
    throw unprocessable(`This report can be grouped by ${Object.keys(report.groups).join(', ')}.`, { group_by: 'Not a column of this report.' });
  }
  return { group_by: by, groups: grouped(list, report.groups[by], report.measure) };
}

export async function overview(query) {
  const range = rangeOf(query);
  const out = {};
  for (const [key, report] of Object.entries(MANAGERIAL)) out[key] = await report(range);
  const lines = await rows(DETAILED.order_lines.sql, range);
  const jobRows = await rows(DETAILED.service_jobs.sql, range);
  const entries = await rows(DETAILED.points_ledger.sql, range);
  return {
    managerial: out,
    detailed: {
      order_lines: { rows: lines.length, delivered: lines.filter((r) => r.status === 'delivered').length },
      service_jobs: { rows: jobRows.length, completed: jobRows.filter((r) => r.status === 'completed').length },
      points_ledger: { rows: entries.length, awards: entries.filter((r) => r.delta > 0).length },
    },
  };
}
