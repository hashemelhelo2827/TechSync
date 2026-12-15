// The money path (PLAN.md §7 W5): catalog -> search -> post/book -> bids ->
// accept -> escrow -> cancel/refund -> review -> history.
// docs/api/CONTRACT.md "Job loop" and "Account". Written as this lane's smoke
// coverage; the graded peer suite is Youssef's (PLAN.md §10.3, D-084).

import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
  makeBid,
  makeService,
  makeSlot,
  pool,
  resetDatabase,
  signUpCompany,
  signUpCustomer,
  signUpTechnician,
  uniqueName,
} from './helpers.js';

beforeEach(resetDatabase);
after(closeDatabase);

const get = (path, token) => request(app).get(path).set(bearer(token));
const post = (path, token) => request(app).post(path).set(bearer(token));

async function customerWithService() {
  const customer = await signUpCustomer();
  const { service } = await makeService();
  return { customer, service };
}

const requestBody = (serviceId, overrides = {}) => ({
  service_id: serviceId,
  priority_level: 'normal',
  location_governorate: 'Cairo',
  location_street: '12 Tahrir St',
  ...overrides,
});

describe('GET /services', () => {
  test('answers 401 without a token', async () => {
    await request(app).get('/services').expect(401);
  });

  test('returns the catalog categories and services', async () => {
    const { customer, service } = await customerWithService();

    const response = await get('/services', customer.token).expect(200);

    assert.ok(response.body.categories.length >= 1);
    const found = response.body.services.find((s) => s.service_id === service.service_id);
    assert.equal(found.name, service.name);
    assert.equal(found.base_price, service.base_price);
  });
});

describe('GET /technicians', () => {
  test('lists active technicians as cards, highest rated first', async () => {
    const customer = await signUpCustomer();
    const low = await signUpTechnician({ skills: ['Plumbing'] });
    const high = await signUpTechnician({ skills: ['Electrical'] });
    await pool.query('UPDATE technicians SET rating_cache = 4.50 WHERE user_id = $1', [low.user.user_id]);
    await pool.query('UPDATE technicians SET rating_cache = 4.90 WHERE user_id = $1', [high.user.user_id]);

    const response = await get('/technicians', customer.token).expect(200);
    const ids = response.body.technicians.map((t) => t.user_id);

    assert.ok(ids.indexOf(high.user.user_id) < ids.indexOf(low.user.user_id));
    const card = response.body.technicians.find((t) => t.user_id === high.user.user_id);
    assert.deepEqual(card.skills, ['Electrical']);
    assert.equal(card.company, null);
    assert.equal(card.finished_jobs, 0);
  });

  test('filters by skill, governorate, rating and availability', async () => {
    const customer = await signUpCustomer();
    const tech = await signUpTechnician({
      skills: ['Electrical'],
      address_governorate: 'Giza',
    });
    await makeSlot(tech.user.user_id, { daysAhead: 2 });

    const bySkill = await get('/technicians?skill=electr', customer.token).expect(200);
    assert.ok(bySkill.body.technicians.some((t) => t.user_id === tech.user.user_id));

    const wrongSkill = await get('/technicians?skill=plumb', customer.token).expect(200);
    assert.ok(!wrongSkill.body.technicians.some((t) => t.user_id === tech.user.user_id));

    const byGov = await get('/technicians?governorate=Cairo', customer.token).expect(200);
    assert.ok(!byGov.body.technicians.some((t) => t.user_id === tech.user.user_id));

    const byRating = await get('/technicians?min_rating=4', customer.token).expect(200);
    assert.ok(!byRating.body.technicians.some((t) => t.user_id === tech.user.user_id));

    const available = await get('/technicians?available=true', customer.token).expect(200);
    assert.ok(available.body.technicians.some((t) => t.user_id === tech.user.user_id));
  });

  test('answers 401 without a token', async () => {
    await request(app).get('/technicians').expect(401);
  });
});

describe('GET /technicians/:id', () => {
  test('returns the profile with qualifications, reviews and free slots only', async () => {
    const customer = await signUpCustomer();
    const tech = await signUpTechnician();
    const free = await makeSlot(tech.user.user_id, { daysAhead: 1 });
    await makeSlot(tech.user.user_id, { daysAhead: 3, isBlocked: true });

    const response = await get(`/technicians/${tech.user.user_id}`, customer.token).expect(200);

    assert.deepEqual(response.body.technician.qualifications, ['Grade A licence']);
    assert.deepEqual(response.body.reviews, []);
    assert.deepEqual(
      response.body.slots.map((s) => s.slot_id),
      [free.slot_id],
    );
  });

  test('answers 404 for an unknown id and for a customer id', async () => {
    const customer = await signUpCustomer();

    await get('/technicians/424242', customer.token).expect(404);
    await get(`/technicians/${customer.user.user_id}`, customer.token).expect(404);
  });
});

describe('POST /requests', () => {
  test('posts a request for bids and records its first event', async () => {
    const { customer, service } = await customerWithService();

    const response = await post('/requests', customer.token)
      .send(requestBody(service.service_id))
      .expect(201);

    assert.equal(response.body.request.status, 'open');
    assert.equal(response.body.request.request_type, 'posted');
    assert.equal(response.body.request.service.name, service.name);
    assert.equal(response.body.request.events[0].status, 'open');
    assert.equal(response.body.request.events[0].actor.user_id, customer.user.user_id);
  });

  test('books a free slot directly', async () => {
    const { customer, service } = await customerWithService();
    const tech = await signUpTechnician();
    const slot = await makeSlot(tech.user.user_id);

    const response = await post('/requests', customer.token)
      .send(requestBody(service.service_id, { slot_id: slot.slot_id }))
      .expect(201);

    assert.equal(response.body.request.request_type, 'direct');
    assert.equal(response.body.request.slot.slot_id, slot.slot_id);
    assert.equal(response.body.request.technician.user_id, tech.user.user_id);
  });

  test('refuses a slot that was just taken, naming the field', async () => {
    const { customer, service } = await customerWithService();
    const other = await signUpCustomer();
    const tech = await signUpTechnician();
    const slot = await makeSlot(tech.user.user_id);

    await post('/requests', customer.token)
      .send(requestBody(service.service_id, { slot_id: slot.slot_id }))
      .expect(201);

    const response = await post('/requests', other.token)
      .send(requestBody(service.service_id, { slot_id: slot.slot_id }))
      .expect(422);
    assert.ok(response.body.error.fields.slot_id);
  });

  test('refuses an unknown service and a non-customer caller', async () => {
    const { customer } = await customerWithService();
    const tech = await signUpTechnician();

    const bad = await post('/requests', customer.token)
      .send(requestBody(424242))
      .expect(422);
    assert.ok(bad.body.error.fields.service_id);

    await post('/requests', tech.token)
      .send(requestBody(1))
      .expect(403);
  });
});

describe('GET /requests/mine and /requests/:id', () => {
  test('a customer sees their requests; a technician sees their booked job', async () => {
    const { customer, service } = await customerWithService();
    const tech = await signUpTechnician();
    const slot = await makeSlot(tech.user.user_id);

    await post('/requests', customer.token)
      .send(requestBody(service.service_id, { slot_id: slot.slot_id }))
      .expect(201);

    const mine = await get('/requests/mine', customer.token).expect(200);
    assert.equal(mine.body.requests.length, 1);

    const jobs = await get('/requests/mine', tech.token).expect(200);
    assert.equal(jobs.body.requests.length, 1);
    assert.equal(jobs.body.requests[0].request_type, 'direct');
  });

  test('a stranger customer gets 404; another technician may bid but sees no street', async () => {
    const { customer, service } = await customerWithService();
    const stranger = await signUpCustomer();
    const tech = await signUpTechnician();

    const created = await post('/requests', customer.token)
      .send(requestBody(service.service_id))
      .expect(201);
    const id = created.body.request.service_request_id;

    await get(`/requests/${id}`, stranger.token).expect(404);

    const peek = await get(`/requests/${id}`, tech.token).expect(200);
    assert.equal(peek.body.request.location_street, null);
    assert.equal(peek.body.request.location_governorate, 'Cairo');
  });

  test('a company account gets 403 from /requests/mine', async () => {
    const company = await signUpCompany();
    await get('/requests/mine', company.token).expect(403);
  });
});

describe('bids, escrow and cancel', () => {
  async function assignedRequest() {
    const { customer, service } = await customerWithService();
    const tech = await signUpTechnician();
    const rival = await signUpTechnician();

    const created = await post('/requests', customer.token)
      .send(requestBody(service.service_id))
      .expect(201);
    const requestId = created.body.request.service_request_id;
    const winning = await makeBid(requestId, tech.user.user_id, { proposed_price: 700 });
    const losing = await makeBid(requestId, rival.user.user_id, { proposed_price: 650 });
    return { customer, tech, rival, requestId, winning, losing };
  }

  test('accepting a bid assigns the request and rejects the rest', async () => {
    const { customer, tech, requestId, winning, losing } = await assignedRequest();

    const response = await post(`/bids/${winning.bid_id}/accept`, customer.token).expect(200);

    assert.equal(response.body.request.status, 'assigned');
    const byId = new Map(response.body.request.bids.map((b) => [b.bid_id, b]));
    assert.equal(byId.get(winning.bid_id).status, 'accepted');
    assert.equal(byId.get(losing.bid_id).status, 'rejected');
    assert.equal(response.body.request.technician.user_id, tech.user.user_id);

    await post(`/bids/${winning.bid_id}/accept`, customer.token).expect(422);
    assert.ok(requestId > 0);
  });

  test('a customer who does not own the request gets 404 on accept', async () => {
    const { winning } = await assignedRequest();
    const other = await signUpCustomer();

    await post(`/bids/${winning.bid_id}/accept`, other.token).expect(404);
  });

  test('paying puts the accepted price in escrow; cash and double-pay are refused', async () => {
    const { customer, tech, requestId, winning } = await assignedRequest();
    await post(`/bids/${winning.bid_id}/accept`, customer.token).expect(200);

    const cash = await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'cash' })
      .expect(422);
    assert.ok(cash.body.error.fields.method);

    const paid = await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'card' })
      .expect(201);
    assert.equal(paid.body.request.payment.status, 'held');
    assert.equal(paid.body.request.payment.amount, 700);
    assert.equal(paid.body.request.payment.discount, 0);

    await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'card' })
      .expect(409);

    const techJobs = await get('/payments/mine', tech.token).expect(200);
    assert.equal(techJobs.body.payments[0].direction, 'in');
    assert.equal(techJobs.body.payments[0].subject.type, 'request');
  });

  test('a services reward lowers what the customer pays, the escrow stays whole', async () => {
    const { customer, requestId, winning } = await assignedRequest();
    await post(`/bids/${winning.bid_id}/accept`, customer.token).expect(200);

    const { rows: rewards } = await pool.query(
      `INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock)
       VALUES ($1, 10, 50, 'services', 5) RETURNING reward_id`,
      [uniqueName('Reward')],
    );
    const { rows: redemptions } = await pool.query(
      'INSERT INTO redemptions (user_id, reward_id) VALUES ($1, $2) RETURNING redemption_id',
      [customer.user.user_id, rewards[0].reward_id],
    );

    const paid = await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'wallet', redemption_id: redemptions[0].redemption_id })
      .expect(201);

    assert.equal(paid.body.request.payment.amount, 700);
    assert.equal(paid.body.request.payment.discount, 50);

    const { rows: after } = await pool.query(
      'SELECT status, payment_id FROM redemptions WHERE redemption_id = $1',
      [redemptions[0].redemption_id],
    );
    assert.equal(after[0].status, 'fulfilled');
    assert.equal(after[0].payment_id, paid.body.request.payment.payment_id);
  });

  test('cancelling an assigned request refunds the held payment and rejects pending bids', async () => {
    const { customer, requestId, winning } = await assignedRequest();
    const lateTech = await signUpTechnician();
    const late = await makeBid(requestId, lateTech.user.user_id, { proposed_price: 600 });
    await post(`/bids/${winning.bid_id}/accept`, customer.token).expect(200);
    await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'card' })
      .expect(201);

    const response = await request(app)
      .patch(`/requests/${requestId}`)
      .set(bearer(customer.token))
      .send({ status: 'cancelled' })
      .expect(200);

    assert.equal(response.body.request.status, 'cancelled');
    assert.equal(response.body.request.payment, null);
    const { rows } = await pool.query(
      'SELECT status FROM payments WHERE service_request_id = $1',
      [requestId],
    );
    assert.equal(rows[0].status, 'refunded');
    const { rows: bids } = await pool.query('SELECT status FROM bids WHERE bid_id = $1', [
      late.bid_id,
    ]);
    assert.equal(bids[0].status, 'rejected');
  });

  test('cancelling after work started is refused', async () => {
    const { customer, requestId } = await assignedRequest();
    await pool.query("UPDATE service_requests SET status = 'in_progress' WHERE service_request_id = $1", [
      requestId,
    ]);

    await request(app)
      .patch(`/requests/${requestId}`)
      .set(bearer(customer.token))
      .send({ status: 'cancelled' })
      .expect(422);
  });
});

describe('POST /reviews', () => {
  async function completedJob() {
    const { customer, service } = await customerWithService();
    const tech = await signUpTechnician();
    const created = await post('/requests', customer.token)
      .send(requestBody(service.service_id))
      .expect(201);
    const requestId = created.body.request.service_request_id;
    const bid = await makeBid(requestId, tech.user.user_id, { status: 'accepted' });
    await pool.query(
      "UPDATE service_requests SET status = 'completed' WHERE service_request_id = $1",
      [requestId],
    );
    return { customer, tech, requestId, bid, service };
  }

  test('rates the technician, refreshes the rating cache, refuses a second review', async () => {
    const { customer, tech, requestId } = await completedJob();

    const created = await post('/reviews', customer.token)
      .send({ technician_id: tech.user.user_id, service_request_id: requestId, rating: 5, comment: 'Great' })
      .expect(201);
    assert.equal(created.body.review.rating, 5);

    const profile = await get(`/technicians/${tech.user.user_id}`, customer.token).expect(200);
    assert.equal(profile.body.technician.rating_cache, 5);
    assert.equal(profile.body.reviews.length, 1);

    await post('/reviews', customer.token)
      .send({ technician_id: tech.user.user_id, service_request_id: requestId, rating: 4 })
      .expect(409);
  });

  test('refuses a bad rating, an undrafted subject, and an unfinished job', async () => {
    const { customer, tech, requestId, service } = await completedJob();

    const badRating = await post('/reviews', customer.token)
      .send({ technician_id: tech.user.user_id, service_request_id: requestId, rating: 6 })
      .expect(422);
    assert.ok(badRating.body.error.fields.rating);

    await post('/reviews', customer.token)
      .send({ service_id: service.service_id, service_request_id: requestId, rating: 5 })
      .expect(422);

    const open = await post('/requests', customer.token)
      .send(requestBody(service.service_id))
      .expect(201);
    await post('/reviews', customer.token)
      .send({
        technician_id: tech.user.user_id,
        service_request_id: open.body.request.service_request_id,
        rating: 5,
      })
      .expect(404);
  });
});

describe('GET /payments/mine and /orders/mine', () => {
  test('payments carry direction, subject and discount', async () => {
    const { customer, service } = await customerWithService();
    const tech = await signUpTechnician();
    const created = await post('/requests', customer.token)
      .send(requestBody(service.service_id))
      .expect(201);
    const requestId = created.body.request.service_request_id;
    const bid = await makeBid(requestId, tech.user.user_id, { status: 'accepted' });
    await pool.query("UPDATE service_requests SET status = 'assigned' WHERE service_request_id = $1", [
      requestId,
    ]);
    await pool.query(
      `INSERT INTO payments (service_request_id, payer_user_id, payee_technician_id, amount, method, status)
       VALUES ($1, $2, $3, $4, 'card', 'held')`,
      [requestId, customer.user.user_id, tech.user.user_id, bid.proposed_price],
    );

    const mine = await get('/payments/mine', customer.token).expect(200);
    assert.equal(mine.body.payments.length, 1);
    assert.equal(mine.body.payments[0].direction, 'out');
    assert.equal(mine.body.payments[0].subject.name, service.name);
    assert.equal(mine.body.payments[0].subject.counterpart.user_id, tech.user.user_id);
    assert.equal(mine.body.payments[0].discount, 0);
    assert.equal(mine.body.payments[0].invoice, null);
  });

  test('orders carry company, lines and payment; companies get 403', async () => {
    const customer = await signUpCustomer();
    const company = await signUpCompany({ company_type: 'supplier_only' });
    const { rows: parts } = await pool.query(
      'INSERT INTO parts (name) VALUES ($1) RETURNING part_id',
      [uniqueName('Part')],
    );
    await pool.query(
      'INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty) VALUES ($1, $2, 120, 9)',
      [company.user.user_id, parts[0].part_id],
    );
    const { rows: orders } = await pool.query(
      'INSERT INTO orders (company_id, placed_by_user_id) VALUES ($1, $2) RETURNING order_id',
      [company.user.user_id, customer.user.user_id],
    );
    await pool.query(
      'INSERT INTO order_items (order_id, part_id, company_id, qty, unit_price_at_order) VALUES ($1, $2, $3, 2, 120)',
      [orders[0].order_id, parts[0].part_id, company.user.user_id],
    );
    await pool.query(
      `INSERT INTO payments (order_id, payer_user_id, payee_company_id, amount, method, status)
       VALUES ($1, $2, $3, 240, 'wallet', 'held')`,
      [orders[0].order_id, customer.user.user_id, company.user.user_id],
    );

    const mine = await get('/orders/mine', customer.token).expect(200);
    assert.equal(mine.body.orders.length, 1);
    assert.equal(mine.body.orders[0].company.company_name, company.user.company_name);
    assert.equal(mine.body.orders[0].items[0].qty, 2);
    assert.equal(mine.body.orders[0].payment.status, 'held');
    assert.equal(mine.body.orders[0].payment.discount, 0);
    assert.equal(mine.body.orders[0].total_price, 240);

    await get('/orders/mine', company.token).expect(403);
  });
});
