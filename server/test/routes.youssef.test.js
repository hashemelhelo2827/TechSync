// The peer suite for Youssef's routes (PLAN.md §10.3 row 4a): company, staff, support, chat, gamification,
// reports, and their role guards. Written from docs/api/CONTRACT.md's Confirmed sections. §10.3 gives it to
// Hashem; Moaz, who built that lane (D-091), wrote it when asked to finish every remaining task. So it is not an
// independent check: Hashem reviews it as the peer (D-103). The lane's own coverage is company, reports, points,
// chats and staff.test.js; this file adds the guard matrix and the flows that cross lanes.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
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
  uniqueName,
} from './helpers.js';

after(closeDatabase);

const send = (method, path, token) => {
  const r = request(app)[method](path);
  return token ? r.set(bearer(token)) : r;
};
const where = { location_governorate: 'Cairo', location_street: '3 Baghdad St' };

// --- 1. the role guards ----------------------------------------------------

const COMPANY = [
  ['get', '/companies/me'], ['put', '/companies/me'], ['get', '/companies/me/inventory'], ['put', '/companies/me/inventory'],
  ['post', '/companies/me/parts'], ['get', '/companies/me/orders'], ['patch', '/companies/me/orders/1'],
  ['get', '/companies/me/technicians'], ['post', '/companies/me/technicians'], ['get', '/companies/me/reviews'],
  ['get', '/companies/me/sales'],
];
const STAFF = [
  ['get', '/staff/users'], ['patch', '/staff/users/1'], ['post', '/staff/admins'], ['get', '/staff/payments'],
  ['get', '/staff/disputes'], ['patch', '/staff/disputes/1'], ['get', '/staff/audit'],
  ['get', '/staff/rewards'], ['post', '/staff/rewards'], ['patch', '/staff/rewards/1'], ['delete', '/staff/rewards/1'],
  ['get', '/staff/badges'], ['post', '/staff/badges'], ['patch', '/staff/badges/1'], ['delete', '/staff/badges/1'],
  ['get', '/staff/challenges'], ['post', '/staff/challenges'], ['patch', '/staff/challenges/1'], ['delete', '/staff/challenges/1'],
  ['get', '/support/users/1'], ['get', '/support/requests'], ['get', '/support/tickets'], ['patch', '/support/tickets/1'],
  ['get', '/reports'], ['get', '/reports/managerial/revenue'], ['get', '/reports/detailed/order_lines'],
];
const EARNERS_ONLY = [
  ['get', '/me/points'], ['get', '/me/badges'], ['get', '/leaderboard'], ['get', '/challenges'],
  ['post', '/challenges/1/join'], ['get', '/rewards'], ['post', '/rewards/1/redeem'],
];
const ANYONE = [['get', '/chats'], ['post', '/chats'], ['get', '/chats/1/messages'], ['post', '/chats/1/messages'], ['patch', '/chats/1']];

describe('role guards', () => {
  const tokens = {};
  before(async () => {
    await resetDatabase();
    tokens.customer = (await signUpCustomer()).token;
    tokens.technician = (await signUpTechnician()).token;
    tokens.company = (await signUpCompany({ company_type: 'both' })).token;
    tokens.staff = await signInStaff();
  });

  test('every endpoint of the lane needs a token (401)', async () => {
    for (const [method, path] of [...COMPANY, ...STAFF, ...EARNERS_ONLY, ...ANYONE]) {
      assert.equal((await send(method, path)).status, 401, `${method} ${path}`);
    }
  });

  const refuses = async (list, types) => {
    for (const [method, path] of list) {
      for (const type of types) {
        const res = await send(method, path, tokens[type]).send({});
        assert.equal(res.status, 403, `${method} ${path} as ${type}: ${res.status}`);
      }
    }
  };
  test('company endpoints answer 403 to every other account type', () => refuses(COMPANY, ['customer', 'technician', 'staff']));
  test('staff, support and reports answer 403 to every other account type', () => refuses(STAFF, ['customer', 'technician', 'company']));
  test('points endpoints answer 403 to staff', () => refuses(EARNERS_ONLY, ['staff']));

  test('a company of the wrong type is refused the pages it has no use for (403)', async () => {
    const parts = (await signUpCompany({ company_type: 'supplier_only' })).token;
    const fitters = (await signUpCompany({ company_type: 'technician_only' })).token;
    for (const path of ['/companies/me/technicians']) assert.equal((await send('get', path, parts)).status, 403, path);
    for (const path of ['/companies/me/inventory', '/companies/me/orders', '/companies/me/sales']) {
      assert.equal((await send('get', path, fitters)).status, 403, path);
    }
    await send('get', '/companies/me/reviews', parts).expect(200);
    await send('get', '/companies/me/reviews', fitters).expect(200);
  });
});

// --- 2. flows across the lanes ---------------------------------------------

/** A finished job of `customer` with `tech`, paid `price`; returns the request id. */
async function finishedJob(customer, tech, price, redemptionId) {
  const { service } = await makeService({ category: uniqueName('Plumbing') });
  const id = (await send('post', '/requests', customer.token).send({ service_id: service.service_id, priority_level: 'normal', ...where }).expect(201))
    .body.request.service_request_id;
  const bid = await send('post', `/requests/${id}/bids`, tech.token).send({ bid_type: 'fixed', proposed_price: price, estimated_minutes: 60 }).expect(201);
  await send('post', `/bids/${bid.body.bid.bid_id}/accept`, customer.token).expect(200);
  await send('post', `/requests/${id}/pay`, customer.token).send({ method: 'card', ...(redemptionId ? { redemption_id: redemptionId } : {}) }).expect(201);
  await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'in_progress' }).expect(200);
  await send('post', `/jobs/${id}/invoice`, tech.token).expect(201);
  await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'completed' }).expect(200);
  return id;
}

describe('the points economy, from the rule builder to checkout', () => {
  beforeEach(async () => {
    await resetDatabase();
    await pool.query('TRUNCATE rewards, badges, challenges RESTART IDENTITY CASCADE');
  });

  test('a staff badge pays points, a staff reward spends them, and the discount reaches the payment', async () => {
    const staff = await signInStaff();
    await send('post', '/staff/badges', staff)
      .send({ name: 'First fix', criteria: 'Finish a job', category: 'customer', tier_label: 'Bronze', metric: 'first_completion', threshold: 1, points_value: 200, icon_url: '/badges/first-fix.svg' })
      .expect(201);
    const reward = await send('post', '/staff/rewards', staff)
      .send({ name: 'Fifty off a service', point_cost: 150, discount_egp: 50, applies_to: 'services', stock: 5 })
      .expect(201);

    const customer = await signUpCustomer();
    const tech = await signUpTechnician();
    await finishedJob(customer, tech, 400);
    const points = await send('get', '/me/points', customer.token).expect(200);
    assert.equal(points.body.balance, 200);
    assert.ok(points.body.ledger.some((l) => l.source_type === 'user_badges' && l.delta === 200));

    const bought = await send('post', `/rewards/${reward.body.reward.reward_id}/redeem`, customer.token).expect(201);
    assert.equal(bought.body.balance, 50);
    const short = await send('post', `/rewards/${reward.body.reward.reward_id}/redeem`, customer.token).expect(422);
    assert.match(short.body.error.message, /^You need 100 more points/);

    const jobId = await finishedJob(customer, tech, 300, bought.body.redemption.redemption_id);
    const pays = (await send('get', '/staff/payments', staff).expect(200)).body.payments;
    const used = pays.find((p) => p.request?.service_request_id === jobId);
    assert.equal(used.amount, 300, 'the payee is paid in full');
    assert.equal(used.discount, 50, 'the buyer paid 50 less');
    const rewards = (await send('get', '/staff/rewards', staff).expect(200)).body.rewards;
    assert.deepEqual([rewards[0].redeemed, rewards[0].waiting, rewards[0].stock], [1, 0, 4]);
  });

  test('a challenge pays its reward once the goal is reached, and staff then cannot change it', async () => {
    const staff = await signInStaff();
    const made = await send('post', '/staff/challenges', staff)
      .send({ title: 'Say something', metric: 'reviews_written', target_value: 1, reward_points: 30, starts_at: '2020-01-01', ends_at: '2099-01-01' })
      .expect(201);
    const id = made.body.challenge.challenge_id;
    const customer = await signUpCustomer();
    const tech = await signUpTechnician();
    await send('post', `/challenges/${id}/join`, customer.token).expect(201);
    const jobId = await finishedJob(customer, tech, 250);
    await send('post', '/reviews', customer.token).send({ technician_id: tech.user.user_id, service_request_id: jobId, rating: 5 }).expect(201);

    const points = await send('get', '/me/points', customer.token).expect(200);
    assert.equal(points.body.balance, 30);
    const again = await send('get', '/me/points', customer.token).expect(200);
    assert.equal(again.body.balance, 30, 'paid once');
    const list = (await send('get', '/staff/challenges', staff).expect(200)).body.challenges;
    assert.deepEqual([list[0].joined, list[0].completed], [1, 1]);
    await send('delete', `/staff/challenges/${id}`, staff).expect(409);
  });
});

describe('parts orders through the company desk', () => {
  beforeEach(resetDatabase);

  test('delivery releases the held payment; cancelling refunds it and puts the stock back', async () => {
    const seller = await signUpCompany({ company_type: 'supplier_only' });
    const buyer = await signUpCustomer();
    const item = (await send('post', '/companies/me/parts', seller.token).send({ name: 'Gasket', unit_price: 80, stock_qty: 6, reorder_level: 1 }).expect(201)).body.item;
    const order = (qty) => send('post', '/orders', buyer.token).send({ company_id: seller.user.user_id, items: [{ part_id: item.part_id, qty }], method: 'cash', ...where }).expect(201);
    const kept = (await order(2)).body.order.order_id;
    const dropped = (await order(3)).body.order.order_id;

    const move = (id, status) => send('patch', `/companies/me/orders/${id}`, seller.token).send({ status });
    await move(kept, 'shipped').expect(200);
    await move(kept, 'delivered').expect(200);
    await move(dropped, 'cancelled').expect(200);
    await move(kept, 'cancelled').expect(422);

    const { rows } = await pool.query('SELECT order_id, status FROM payments WHERE order_id = ANY($1) ORDER BY order_id', [[kept, dropped]]);
    assert.deepEqual(rows.map((r) => r.status), ['released', 'refunded']);
    const stock = (await send('get', '/companies/me/inventory', seller.token).expect(200)).body;
    assert.ok(JSON.stringify(stock).includes('"stock_qty":4'), 'six less two delivered; the three cancelled came back');
    const sales = (await send('get', '/companies/me/sales', seller.token).expect(200)).body;
    assert.ok(JSON.stringify(sales).includes('160'), 'the delivered order counts as revenue');
  });
});

describe('the staff desk', () => {
  beforeEach(resetDatabase);

  test('disabling an account signs it out everywhere; reactivating lets it back in', async () => {
    const staff = await signInStaff();
    const tech = await signUpTechnician();
    await send('patch', `/staff/users/${tech.user.user_id}`, staff).send({ is_active: false }).expect(200);
    await send('get', '/me/points', tech.token).expect(401);
    await send('get', '/chats', tech.token).expect(401);
    await send('post', '/auth/login').send({ email: tech.user.email, password: 'correct-horse-1' }).expect(403);
    const back = await send('patch', `/staff/users/${tech.user.user_id}`, staff).send({ is_active: true }).expect(200);
    assert.deepEqual(back.body.history.map((h) => h.action), ['reactivated', 'deactivated']);
    await send('post', '/auth/login').send({ email: tech.user.email, password: 'correct-horse-1' }).expect(200);
  });

  test('reports are built from the job loop’s money, inside the range asked for', async () => {
    const staff = await signInStaff();
    await finishedJob(await signUpCustomer(), await signUpTechnician(), 640);
    const all = (await send('get', '/reports/managerial/revenue', staff).expect(200)).body;
    assert.ok(JSON.stringify(all).includes('640'));
    const none = (await send('get', '/reports/managerial/revenue?from=1990-01-01&to=1990-01-31', staff).expect(200)).body;
    assert.ok(!JSON.stringify(none).includes('640'));
    await send('get', '/reports/managerial/revenue?from=2026-02-30', staff).expect(422);
    await send('get', '/reports/managerial/nope', staff).expect(404);
  });
});

describe('chats between lanes', () => {
  beforeEach(resetDatabase);

  test('a company asks support; staff read it and answer; an outsider gets 404', async () => {
    const staff = await signInStaff();
    const company = await signUpCompany();
    const outsider = await signUpCustomer();
    const opened = await send('post', '/chats', company.token).send({ to_support: true, content: 'An order is stuck.' }).expect(201);
    const id = opened.body.chat.session_id;
    const inbox = (await send('get', '/chats', staff).expect(200)).body.chats;
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].unread, 1);
    assert.equal(inbox[0].other.company_name, company.user.company_name);
    await send('post', `/chats/${id}/messages`, staff).send({ content: 'Looking at it now.' }).expect(201);
    const thread = (await send('get', `/chats/${id}/messages`, company.token).expect(200)).body;
    assert.deepEqual(thread.messages.map((m) => [m.message_id, m.mine]), [[1, true], [2, false]]);
    await send('get', `/chats/${id}/messages`, outsider.token).expect(404);
    await send('patch', `/chats/${id}`, company.token).send({ status: 'closed' }).expect(200);
    await send('post', `/chats/${id}/messages`, staff).send({ content: 'One more thing' }).expect(422);
  });
});
