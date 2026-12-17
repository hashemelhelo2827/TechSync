// The eleven report views (migration 019) through /reports (PLAN.md §3.3;
// docs/api/CONTRACT.md "Reports"). Lane-owner coverage; the graded peer suite
// is routes.youssef.test.js (PLAN.md §10.3 row 4a, D-084).

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
  makeService,
  pool,
  resetDatabase,
  signUpCompany,
  signUpCustomer,
  signUpTechnician,
  uniqueEmail,
  uniqueName,
  uniquePhone,
} from './helpers.js';

const get = (path, token) => request(app).get(path).set(bearer(token));
const post = (path, token) => request(app).post(path).set(bearer(token));
const patch = (path, token) => request(app).patch(path).set(bearer(token));

const where = { location_governorate: 'Alexandria', location_street: '2 Corniche' };
let staff;
let customer;
let tech;

/** A staff account made the way the demo seed makes the first admin. */
export async function signInStaff() {
  const email = uniqueEmail('staff');
  await pool.query('SELECT sp_create_admin($1, $2, $3, $4, $5, $6, NULL)', [
    email, uniquePhone(), await bcrypt.hash('correct-horse-1', 10), 'Salma', 'Admin', 'morning',
  ]);
  const res = await request(app).post('/auth/login').send({ email, password: 'correct-horse-1' }).expect(200);
  return res.body.token;
}

// One finished job (700), one cancelled request, one delivered order (2 x 100).
before(async () => {
  await resetDatabase();
  staff = await signInStaff();
  customer = await signUpCustomer();
  tech = await signUpTechnician();
  const { service } = await makeService({ category: uniqueName('Plumbing') });

  const posted = await post('/requests', customer.token).send({ service_id: service.service_id, priority_level: 'normal', ...where }).expect(201);
  const id = posted.body.request.service_request_id;
  const bid = await post(`/requests/${id}/bids`, tech.token).send({ bid_type: 'fixed', proposed_price: 700, estimated_minutes: 60 }).expect(201);
  await post(`/bids/${bid.body.bid.bid_id}/accept`, customer.token).expect(200);
  await post(`/requests/${id}/pay`, customer.token).send({ method: 'card' }).expect(201);
  await patch(`/jobs/${id}/status`, tech.token).send({ status: 'in_progress' }).expect(200);
  await post(`/jobs/${id}/invoice`, tech.token).expect(201);
  await patch(`/jobs/${id}/status`, tech.token).send({ status: 'completed' }).expect(200);
  await post('/reviews', customer.token).send({ technician_id: tech.user.user_id, service_request_id: id, rating: 4 }).expect(201);

  const other = await post('/requests', customer.token).send({ service_id: service.service_id, priority_level: 'low', ...where }).expect(201);
  await patch(`/requests/${other.body.request.service_request_id}`, customer.token).send({ status: 'cancelled' }).expect(200);

  const seller = await signUpCompany();
  const part = await post('/companies/me/parts', seller.token)
    .send({ name: 'Gasket', unit_price: 100, stock_qty: 9, reorder_level: 1 })
    .expect(201);
  const order = await post('/orders', customer.token)
    .send({ company_id: seller.user.user_id, items: [{ part_id: part.body.item.part_id, qty: 2 }], method: 'card', ...where })
    .expect(201);
  await patch(`/companies/me/orders/${order.body.order.order_id}`, seller.token).send({ status: 'shipped' }).expect(200);
  await patch(`/companies/me/orders/${order.body.order.order_id}`, seller.token).send({ status: 'delivered' }).expect(200);

  // The test database has no reference seed, so no badge can be granted: write the ledger directly.
  await pool.query(
    `INSERT INTO points_ledger (user_id, delta, reason, source_type, source_id) VALUES
       ($1, 350, 'Badge earned: test', 'user_badges', 1),
       ($1, -50, 'Reward: test', 'redemptions', 1),
       ($2, 60, 'Challenge completed: test', 'user_challenges', 1)`,
    [customer.user.user_id, tech.user.user_id],
  );
  await pool.query(
    "INSERT INTO tiers (tier_name, min_lifetime_points) VALUES ('Bronze', 0), ('Silver', 300) ON CONFLICT DO NOTHING",
  );
});
after(closeDatabase);

describe('access', () => {
  test('staff only; unknown keys are 404; a bad day is 422', async () => {
    await get('/reports', customer.token).expect(403);
    await request(app).get('/reports').expect(401);
    await get('/reports/managerial/nope', staff).expect(404);
    await get('/reports/detailed/nope', staff).expect(404);
    const bad = await get('/reports/managerial/jobs?from=yesterday', staff).expect(422);
    assert.ok(bad.body.error.fields.from);
  });
});

describe('managerial', () => {
  test('revenue counts held and released payments, split by kind', async () => {
    const res = await get('/reports/managerial/revenue', staff).expect(200);
    assert.equal(res.body.count, 2);
    assert.equal(res.body.sum, 900);
    assert.equal(res.body.min, 200);
    assert.equal(res.body.max, 700);
    assert.equal(res.body.avg, 450);
    assert.equal(res.body.services_sum, 700);
    assert.equal(res.body.parts_sum, 200);
    assert.deepEqual(res.body.months, [{ month: new Date().toISOString().slice(0, 7), count: 2, sum: 900 }]);
  });

  test('a range with no rows gives null statistics, never 0 for min/max/avg', async () => {
    const res = await get('/reports/managerial/revenue?from=1990-01-01&to=1990-01-31', staff).expect(200);
    assert.deepEqual([res.body.count, res.body.min, res.body.max, res.body.avg], [0, null, null, null]);
    assert.deepEqual(res.body.months, []);
  });

  test('jobs lists every status and times the completed one', async () => {
    const res = await get('/reports/managerial/jobs', staff).expect(200);
    assert.equal(res.body.total, 2);
    assert.deepEqual(res.body.by_status.map((s) => s.status), ['open', 'assigned', 'in_progress', 'completed', 'cancelled']);
    assert.equal(res.body.by_status.find((s) => s.status === 'completed').count, 1);
    assert.equal(res.body.by_status.find((s) => s.status === 'cancelled').count, 1);
    assert.equal(res.body.completed, 1);
    assert.equal(typeof res.body.completion_hours.avg, 'number');
  });

  test('ratings, bids, users and escrow agree with the data', async () => {
    const ratings = (await get('/reports/managerial/ratings', staff).expect(200)).body;
    assert.equal(ratings.count, 1);
    assert.equal(ratings.technicians[0].technician_id, tech.user.user_id);
    assert.equal(ratings.technicians[0].avg, 4);

    const bids = (await get('/reports/managerial/bids', staff).expect(200)).body;
    assert.deepEqual([bids.bids, bids.accepted, bids.acceptance_rate, bids.price.avg], [1, 1, 1, 700]);

    const users = (await get('/reports/managerial/users', staff).expect(200)).body;
    assert.equal(users.total, 4);
    assert.deepEqual(users.by_type.map((t) => t.count), [1, 1, 1, 1]);

    const escrow = (await get('/reports/managerial/escrow', staff).expect(200)).body;
    assert.deepEqual(escrow.by_status.map((s) => [s.status, s.count]), [['pending', 0], ['held', 0], ['released', 2], ['refunded', 0]]);
    assert.equal(escrow.disputes, 0);
  });

  test('points: issued, spent, by source and the top accounts', async () => {
    const pts = (await get('/reports/managerial/points', staff).expect(200)).body;
    assert.deepEqual([pts.issued, pts.spent, pts.entries, pts.users, pts.all_users], [410, -50, 3, 2, 4]);
    assert.equal(pts.avg_per_user, 180);
    assert.deepEqual(pts.by_source, [
      { source_type: 'user_badges', count: 1, points: 350 },
      { source_type: 'user_challenges', count: 1, points: 60 },
      { source_type: 'redemptions', count: 1, points: -50 },
    ]);
    assert.deepEqual(pts.by_role.map((r) => r.points), [300, 60, 0]);
    assert.equal(pts.top[0].user_id, customer.user.user_id);
    assert.equal(pts.top[0].points, 300);
  });

  test('tiers place lifetime awards (spending never lowers them) on the ladder', async () => {
    const tiers = (await get('/reports/managerial/tiers', staff).expect(200)).body;
    assert.equal(tiers.users, 2);
    assert.deepEqual([tiers.lifetime.min, tiers.lifetime.max, tiers.lifetime.sum], [60, 350, 410]);
    assert.deepEqual(tiers.by_tier.map((t) => [t.tier_name, t.users]), [['Bronze', 1], ['Silver', 1]]);
  });

  test('GET /reports bundles every managerial body and the detailed counts', async () => {
    const res = await get('/reports', staff).expect(200);
    assert.deepEqual(Object.keys(res.body.managerial), ['revenue', 'jobs', 'ratings', 'bids', 'users', 'escrow', 'points', 'tiers']);
    assert.deepEqual(res.body.detailed.order_lines, { rows: 1, delivered: 1 });
    assert.deepEqual(res.body.detailed.service_jobs, { rows: 2, completed: 1 });
  });
});

describe('detailed', () => {
  test('order lines, with group_by over line_total', async () => {
    const res = await get('/reports/detailed/order_lines', staff).expect(200);
    assert.equal(res.body.rows.length, 1);
    assert.equal(res.body.rows[0].line_total, 200);
    const grouped = await get('/reports/detailed/order_lines?group_by=status', staff).expect(200);
    assert.deepEqual(grouped.body.groups, [{ group: 'delivered', rows: 1, count: 1, sum: 200, min: 200, max: 200, avg: 200 }]);
    await get('/reports/detailed/order_lines?group_by=qty', staff).expect(422);
  });

  test('service jobs: amount is the accepted bid, null without one', async () => {
    const res = await get('/reports/detailed/service_jobs?group_by=status', staff).expect(200);
    const byStatus = Object.fromEntries(res.body.groups.map((g) => [g.group, g]));
    assert.equal(byStatus.completed.sum, 700);
    assert.equal(byStatus.cancelled.count, 0);
    assert.equal(byStatus.cancelled.avg, null);
  });

  test('the ledger carries each account’s running balance', async () => {
    const res = await get('/reports/detailed/points_ledger', staff).expect(200);
    const seen = new Map();
    for (const row of res.body.rows) {
      seen.set(row.user, (seen.get(row.user) ?? 0) + row.delta);
      assert.equal(row.balance, seen.get(row.user));
    }
  });
});
