// The staff desk and the points rule builder (PLAN.md §4 "Staff", "Support";
// docs/api/CONTRACT.md "Staff", "Staff: points rules"; D-059, D-070, D-075).
// Lane-owner coverage; the graded peer suite is routes.youssef.test.js
// (PLAN.md §10.3 row 4a).

import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
  makeService,
  pool,
  resetDatabase,
  signInStaff,
  signUpCompany,
  signUpCustomer,
  signUpTechnician,
  uniqueEmail,
  uniqueName,
  uniquePhone,
} from './helpers.js';

// The rule tables are not account tables, so resetDatabase leaves them; this
// suite owns them while it runs (files run one at a time).
beforeEach(async () => {
  await resetDatabase();
  await pool.query('TRUNCATE rewards, badges, challenges RESTART IDENTITY CASCADE');
});
after(closeDatabase);

const get = (path, token) => request(app).get(path).set(bearer(token));
const post = (path, token) => request(app).post(path).set(bearer(token));
const patch = (path, token) => request(app).patch(path).set(bearer(token));
const del = (path, token) => request(app).delete(path).set(bearer(token));
const idOf = async (token) => (await get('/auth/me', token).expect(200)).body.user.user_id;

/** A paid job: the request, its held payment, and the people on it. */
async function paidJob() {
  const customer = await signUpCustomer();
  const tech = await signUpTechnician();
  const { service } = await makeService({ category: uniqueName('Plumbing') });
  const posted = await post('/requests', customer.token)
    .send({ service_id: service.service_id, priority_level: 'normal', location_governorate: 'Cairo', location_street: '1 Nile St' })
    .expect(201);
  const id = posted.body.request.service_request_id;
  const bid = await post(`/requests/${id}/bids`, tech.token).send({ bid_type: 'fixed', proposed_price: 500, estimated_minutes: 60 }).expect(201);
  await post(`/bids/${bid.body.bid.bid_id}/accept`, customer.token).expect(200);
  await post(`/requests/${id}/pay`, customer.token).send({ method: 'card' }).expect(201);
  const { rows } = await pool.query('SELECT payment_id FROM payments WHERE service_request_id = $1', [id]);
  return { customer, tech, requestId: id, paymentId: rows[0].payment_id };
}

describe('the staff gate', () => {
  test('every staff and support path refuses other accounts with the mock’s message', async () => {
    const customer = await signUpCustomer();
    for (const path of ['/staff/users', '/staff/rewards', '/support/tickets', '/support/requests']) {
      const res = await get(path, customer.token).expect(403);
      assert.equal(res.body.error.message, 'Only staff can do this.');
    }
    await request(app).get('/staff/users').expect(401);
  });
});

describe('accounts', () => {
  test('lists every account with technician and staff extras, filtered by type and text', async () => {
    const staff = await signInStaff();
    const company = await signUpCompany();
    const tech = await signUpTechnician();
    await pool.query('UPDATE technicians SET company_id = $1 WHERE user_id = $2', [company.user.user_id, tech.user.user_id]);

    const all = (await get('/staff/users', staff).expect(200)).body.users;
    assert.equal(all.length, 3);
    assert.ok(all.every((u) => !('hashed_password' in u)));
    const me = all.find((u) => u.user_type === 'staff');
    assert.equal(me.privilege, 'standard');
    assert.equal(me.department_shift, 'morning');

    const techs = (await get('/staff/users?type=technician', staff).expect(200)).body.users;
    assert.deepEqual(techs.map((u) => u.user_id), [tech.user.user_id]);
    assert.equal(techs[0].company_name, company.user.company_name);
    assert.equal(techs[0].rating_cache, null);

    // the text matches the company itself and the technician it employs
    const found = (await get(`/staff/users?q=${encodeURIComponent(company.user.company_name.toUpperCase())}`, staff).expect(200)).body.users;
    assert.deepEqual(found.map((u) => u.user_id), [company.user.user_id, tech.user.user_id]);
  });

  test('verifying and disabling write one history row each, and staff cannot disable themselves', async () => {
    const staff = await signInStaff();
    const staffId = await idOf(staff);
    const tech = await signUpTechnician();
    const res = await patch(`/staff/users/${tech.user.user_id}`, staff).send({ is_verified: true, is_active: false }).expect(200);
    assert.equal(res.body.user.is_verified, true);
    assert.equal(res.body.user.is_active, false);
    assert.deepEqual(res.body.history.map((h) => h.action).sort(), ['deactivated', 'verified']);
    assert.equal(res.body.history[0].staff.user_id, staffId);
    assert.equal(res.body.user.jobs_done, 0);
    assert.deepEqual(res.body.activity, { orders_placed: 0, paid: 0, reviews_written: 0, tickets: 0, points: 0, tier: null });

    // nothing changes, nothing is written
    const same = await patch(`/staff/users/${tech.user.user_id}`, staff).send({ is_verified: true }).expect(200);
    assert.equal(same.body.history.length, 2);
    await request(app).get('/auth/me').set(bearer(tech.token)).expect(401);

    const self = await patch(`/staff/users/${staffId}`, staff).send({ is_active: false }).expect(422);
    assert.equal(self.body.error.message, 'You can’t disable your own account.');
    await get('/support/users/999999', staff).expect(404);
  });

  test('one account’s detail carries the money it paid and its tier', async () => {
    const staff = await signInStaff();
    const { customer } = await paidJob();
    await pool.query('TRUNCATE tiers');
    await pool.query("INSERT INTO tiers (tier_name, min_lifetime_points) VALUES ('Bronze', 0), ('Silver', 300)");
    await pool.query("INSERT INTO points_ledger (user_id, delta, reason, source_type, source_id) VALUES ($1, 40, 'Test award', 'user_badges', 1)", [customer.user.user_id]);
    const res = await get(`/support/users/${customer.user.user_id}`, staff).expect(200);
    assert.equal(res.body.user.requests, 1);
    assert.equal(res.body.activity.paid, 500);
    assert.equal(res.body.activity.points, 40);
    assert.equal(res.body.activity.tier, 'Bronze');
  });

  test('an admin creates another admin through sp_create_admin', async () => {
    const staff = await signInStaff();
    const bad = await post('/staff/admins', staff).send({ first_name: ' ', password: 'short' }).expect(422);
    assert.deepEqual(Object.keys(bad.body.error.fields).sort(), ['email', 'first_name', 'last_name', 'password', 'phone_number']);

    const body = { first_name: 'Ada', last_name: 'Min', email: uniqueEmail('admin'), phone_number: uniquePhone(), password: 'longenough', department_shift: 'night' };
    const made = await post('/staff/admins', staff).send(body).expect(201);
    assert.equal(made.body.user.user_type, 'staff');
    assert.equal(made.body.user.role, 'admin');
    assert.equal(made.body.user.department_shift, 'night');
    await request(app).post('/auth/login').send({ email: body.email, password: 'longenough' }).expect(200);

    const again = await post('/staff/admins', staff).send({ ...body, email: body.email.toUpperCase(), phone_number: uniquePhone() }).expect(409);
    assert.equal(again.body.error.fields.email, 'An account already uses this email.');
    const { rows } = await pool.query("SELECT actor_user_id FROM audit_logs WHERE action = 'create_admin' AND entity_id = $1", [made.body.user.user_id]);
    assert.deepEqual(rows, [{ actor_user_id: await idOf(staff) }]);
  });

  test('support staff cannot modify staff accounts (403)', async () => {
    const admin = await signInStaff();
    const adminId = await idOf(admin);
    const supportEmail = uniqueEmail('support');
    await post('/staff/admins', admin)
      .send({
        first_name: 'Sami',
        last_name: 'Support',
        email: supportEmail,
        phone_number: uniquePhone(),
        password: 'longenough',
        role: 'support',
        department_shift: 'morning',
      })
      .expect(201);
    const login = await request(app)
      .post('/auth/login')
      .send({ email: supportEmail, password: 'longenough' })
      .expect(200);
    await patch(`/staff/users/${adminId}`, login.body.token)
      .send({ is_active: false })
      .expect(403);
  });
});

describe('money and the job loop', () => {
  test('payments show who paid whom for what, and the dispute over them', async () => {
    const staff = await signInStaff();
    const { customer, tech, requestId, paymentId } = await paidJob();
    await pool.query('INSERT INTO disputes (payment_id, raised_by) VALUES ($1, $2)', [paymentId, customer.user.user_id]);

    const [p] = (await get('/staff/payments', staff).expect(200)).body.payments;
    assert.equal(p.payment_id, paymentId);
    assert.equal(p.payer.user_id, customer.user.user_id);
    assert.equal(p.payee.user_id, tech.user.user_id);
    assert.equal(p.request.service_request_id, requestId);
    assert.equal(p.order, null);
    assert.equal(p.dispute.status, 'open');
    assert.equal(p.discount, 0);

    const [r] = (await get('/support/requests', staff).expect(200)).body.requests;
    assert.equal(r.service_request_id, requestId);
    assert.equal(r.dispute.status, 'open');
  });

  test('a dispute moves forward only, and closing it needs a resolution', async () => {
    const staff = await signInStaff();
    const { customer, requestId, paymentId } = await paidJob();
    const { rows } = await pool.query('INSERT INTO disputes (payment_id, raised_by) VALUES ($1, $2) RETURNING dispute_id', [paymentId, customer.user.user_id]);
    const id = rows[0].dispute_id;

    const [d] = (await get('/staff/disputes', staff).expect(200)).body.disputes;
    assert.equal(d.raised_by.user_id, customer.user.user_id);
    assert.equal(d.payment.amount, 500);
    assert.equal(d.request.service_request_id, requestId);
    assert.ok(d.request.events.length >= 1);

    await patch(`/staff/disputes/${id}`, staff).send({ status: 'investigating' }).expect(200);
    const blank = await patch(`/staff/disputes/${id}`, staff).send({ status: 'resolved', resolution: ' ' }).expect(422);
    assert.equal(blank.body.error.fields.resolution, 'Write what was decided.');
    const done = await patch(`/staff/disputes/${id}`, staff).send({ status: 'resolved', resolution: ' Refund half ' }).expect(200);
    assert.equal(done.body.dispute.resolution, 'Refund half');
    assert.ok(done.body.dispute.resolved_at);
    const back = await patch(`/staff/disputes/${id}`, staff).send({ status: 'open' }).expect(422);
    assert.equal(back.body.error.message, 'A dispute that is resolved can’t become open.');
  });

  test('customer opens a dispute via POST /disputes and staff resolves it with an escrow refund', async () => {
    const staff = await signInStaff();
    const { customer, requestId, paymentId } = await paidJob();

    const created = await post('/disputes', customer.token)
      .send({ payment_id: paymentId, reason: 'Work was not completed properly.' })
      .expect(201);
    const id = created.body.dispute.dispute_id;
    assert.equal(created.body.dispute.status, 'open');
    assert.equal(created.body.dispute.payment.payment_id, paymentId);
    assert.equal(created.body.dispute.request.service_request_id, requestId);

    const resolved = await patch(`/staff/disputes/${id}`, staff)
      .send({ status: 'resolved', resolution: 'Full refund issued.', payment_action: 'refund' })
      .expect(200);
    assert.equal(resolved.body.dispute.status, 'resolved');
    assert.equal(resolved.body.dispute.payment.status, 'refunded');
  });

  test('allows company and part reviews after a delivered order while service_id stays 422', async () => {
    const customer = await signUpCustomer();
    const company = await signUpCompany({ company_type: 'supplier_only' });
    const { rows: parts } = await pool.query(
      'INSERT INTO parts (name) VALUES ($1) RETURNING *',
      [uniqueName('Filter')],
    );
    const partId = parts[0].part_id;
    await pool.query(
      `INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty, is_listed)
       VALUES ($1, $2, 120, 5, true)`,
      [company.user.user_id, partId],
    );
    const placed = await post('/orders', customer.token)
      .send({
        company_id: company.user.user_id,
        items: [{ part_id: partId, qty: 1 }],
        location_governorate: 'Cairo',
        location_street: '1 Nile St',
        method: 'cash',
      })
      .expect(201);
    const orderId = placed.body.order.order_id;
    await patch(`/companies/me/orders/${orderId}`, company.token).send({ status: 'shipped' }).expect(200);
    await patch(`/companies/me/orders/${orderId}`, company.token).send({ status: 'delivered' }).expect(200);

    await post('/reviews', customer.token)
      .send({ company_id: company.user.user_id, order_id: orderId, rating: 5, comment: 'Fast delivery' })
      .expect(201);
    await post('/reviews', customer.token)
      .send({ part_id: partId, order_id: orderId, rating: 4, comment: 'Fits well' })
      .expect(201);

    const { service } = await makeService();
    await post('/reviews', customer.token)
      .send({ service_id: service.service_id, rating: 5 })
      .expect(422);
  });
});

describe('support tickets', () => {
  test('taking a ticket assigns it, closing stamps it, and a finished one cannot be escalated', async () => {
    const staff = await signInStaff();
    const staffId = await idOf(staff);
    const customer = await signUpCustomer();
    const { rows } = await pool.query(
      "INSERT INTO support_tickets (author_user_id, ticket_kind, subject, body) VALUES ($1, 'complaint', 'Late', 'He was late') RETURNING ticket_id",
      [customer.user.user_id],
    );
    const id = rows[0].ticket_id;

    const taken = await patch(`/support/tickets/${id}`, staff).send({ status: 'in_progress', is_escalated: true }).expect(200);
    assert.equal(taken.body.ticket.assigned_to.user_id, staffId);
    assert.equal(taken.body.ticket.author.user_id, customer.user.user_id);
    assert.equal(taken.body.ticket.is_escalated, true);

    const closed = await patch(`/support/tickets/${id}`, staff).send({ status: 'closed' }).expect(200);
    assert.ok(closed.body.ticket.closed_at);
    const late = await patch(`/support/tickets/${id}`, staff).send({ is_escalated: false }).expect(422);
    assert.equal(late.body.error.message, 'This ticket is finished, so it can’t be escalated.');
    const bad = await patch(`/support/tickets/${id}`, staff).send({ status: 'open' }).expect(422);
    assert.equal(bad.body.error.message, 'A ticket that is closed can’t become open.');
    assert.equal((await get('/support/tickets', staff).expect(200)).body.tickets.length, 1);
  });
});

describe('the points rule builder', () => {
  const reward = { name: uniqueName('Fifty off'), point_cost: 100, discount_egp: 50, applies_to: 'services', stock: 2 };

  test('a bought reward keeps its value and where it applies, and cannot be deleted', async () => {
    const staff = await signInStaff();
    const made = await post('/staff/rewards', staff).send(reward).expect(201);
    const id = made.body.reward.reward_id;
    assert.equal(made.body.reward.redeemed, 0);
    const dup = await post('/staff/rewards', staff).send({ ...reward, name: reward.name.toUpperCase() }).expect(422);
    assert.equal(dup.body.error.fields.name, 'Another reward already has this name.');

    const customer = await signUpCustomer();
    await pool.query("INSERT INTO points_ledger (user_id, delta, reason, source_type, source_id) VALUES ($1, 500, 'Test award', 'user_badges', 1)", [customer.user.user_id]);
    await post(`/rewards/${id}/redeem`, customer.token).expect(201);

    const locked = await patch(`/staff/rewards/${id}`, staff).send({ discount_egp: 60, applies_to: 'orders' }).expect(422);
    assert.deepEqual(Object.keys(locked.body.error.fields).sort(), ['applies_to', 'discount_egp']);
    const restock = await patch(`/staff/rewards/${id}`, staff).send({ stock: 0 }).expect(200);
    assert.equal(restock.body.reward.stock, 0);
    assert.equal(restock.body.reward.redeemed, 1);
    assert.equal(restock.body.reward.waiting, 1);
    await del(`/staff/rewards/${id}`, staff).expect(409);

    const spare = await post('/staff/rewards', staff).send({ ...reward, name: uniqueName('Spare') }).expect(201);
    await del(`/staff/rewards/${spare.body.reward.reward_id}`, staff).expect(204);
    await del(`/staff/rewards/${spare.body.reward.reward_id}`, staff).expect(404);
  });

  test('accepts decimal reward discount_egp such as 19.99', async () => {
    const staff = await signInStaff();
    const res = await post('/staff/rewards', staff)
      .send({ ...reward, name: uniqueName('Decimal reward'), discount_egp: 19.99 })
      .expect(201);
    assert.equal(res.body.reward.discount_egp, 19.99);
  });

  test('badges check metric against account type, and a held badge keeps what earns it', async () => {
    const staff = await signInStaff();
    const list = await get('/staff/badges', staff).expect(200);
    assert.ok(list.body.metrics.some((m) => m.metric === 'verified' && m.for.includes('company')));

    const badge = { name: 'Lister', criteria: 'List parts', category: 'company', tier_label: 'Bronze', metric: 'active_listings', threshold: 1, points_value: 25, icon_url: '/badges/lister.svg' };
    const wrong = await post('/staff/badges', staff).send({ ...badge, category: 'customer' }).expect(422);
    assert.equal(wrong.body.error.fields.metric, 'This count doesn’t apply to that account type.');
    const made = await post('/staff/badges', staff).send(badge).expect(201);
    const id = made.body.badge.badge_id;
    assert.equal(made.body.badge.holders, 0);

    // a company that lists a part qualifies, and its next points read awards the badge
    const company = await signUpCompany();
    await post('/companies/me/parts', company.token).send({ name: 'Valve', unit_price: 10, stock_qty: 1, reorder_level: 0 }).expect(201);
    const points = await get('/me/points', company.token).expect(200);
    assert.equal(points.body.balance, 25);

    const locked = await patch(`/staff/badges/${id}`, staff).send({ ...badge, threshold: 5, points_value: 40 }).expect(422);
    assert.deepEqual(Object.keys(locked.body.error.fields), ['threshold']);
    const renamed = await patch(`/staff/badges/${id}`, staff).send({ ...badge, name: 'Top lister', points_value: 40 }).expect(200);
    assert.equal(renamed.body.badge.holders, 1);
    const gone = await del(`/staff/badges/${id}`, staff).expect(409);
    assert.equal(gone.body.error.message, '1 account holds this badge, so it can’t be deleted.');
  });

  test('challenges run from the first day to the end of the last, and lock once joined', async () => {
    const staff = await signInStaff();
    const body = { title: 'Review week', metric: 'reviews_written', target_value: 2, reward_points: 30, starts_at: '2020-01-01', ends_at: '2099-01-01' };
    const bad = await post('/staff/challenges', staff).send({ ...body, ends_at: '2019-12-31' }).expect(422);
    assert.equal(bad.body.error.fields.ends_at, 'The last day can’t come before the first.');

    const made = await post('/staff/challenges', staff).send(body).expect(201);
    const c = made.body.challenge;
    assert.equal(c.starts_at, '2020-01-01T00:00:00.000Z');
    assert.equal(c.ends_at, '2099-01-01T23:59:59.999Z');
    assert.equal(c.state, 'running');
    assert.deepEqual(c.open_to, ['customer', 'technician', 'company']);

    const customer = await signUpCustomer();
    await post(`/challenges/${c.challenge_id}/join`, customer.token).expect(201);
    const locked = await patch(`/staff/challenges/${c.challenge_id}`, staff).send({ ...body, target_value: 5, starts_at: '2020-01-02' }).expect(422);
    assert.deepEqual(Object.keys(locked.body.error.fields).sort(), ['starts_at', 'target_value']);
    const longer = await patch(`/staff/challenges/${c.challenge_id}`, staff).send({ ...body, title: 'Review month', ends_at: '2099-02-01' }).expect(200);
    assert.equal(longer.body.challenge.joined, 1);
    assert.equal(longer.body.challenge.title, 'Review month');
    await del(`/staff/challenges/${c.challenge_id}`, staff).expect(409);
  });
});
