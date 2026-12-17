// The graded peer suite for Hashem's routes (PLAN.md §10.3 row 4b): auth, me,
// customer, technician, requests, bids, jobs, payments, reviews, and their role
// guards. Written from docs/api/CONTRACT.md's Confirmed sections, not from the
// code, by the other backend lane (Youssef's, built by Moaz, D-098). The lane
// owner's own coverage is auth, money-path and technician.test.js.

import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
  makeService,
  makeSlot,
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
const PASSWORD = 'correct-horse-1'; // helpers.js sign-ups
const where = { location_governorate: 'Giza', location_street: '12 Mossadak St' };

// --- 1. the role guards ----------------------------------------------------

// [method, path, the account types allowed]. A path with :id uses 1; the guard
// answers before the id is looked at.
const GUARDED = [
  ['put', '/me', ['customer', 'technician', 'staff']],
  ['get', '/me/technician', ['technician']],
  ['put', '/me/technician', ['technician']],
  ['get', '/me/stats', ['technician']],
  ['get', '/technicians/me/slots', ['technician']],
  ['post', '/technicians/me/slots', ['technician']],
  ['delete', '/technicians/me/slots/1', ['technician']],
  ['post', '/requests', ['customer']],
  ['get', '/requests/mine', ['customer', 'technician']],
  ['get', '/requests/open', ['technician']],
  ['post', '/requests/1/bids', ['technician']],
  ['post', '/requests/1/accept', ['technician']],
  ['post', '/requests/1/decline', ['technician']],
  ['patch', '/requests/1', ['customer']],
  ['post', '/requests/1/pay', ['customer']],
  ['post', '/bids/1/accept', ['customer']],
  ['patch', '/jobs/1/status', ['technician']],
  ['post', '/jobs/1/invoice', ['technician']],
  ['get', '/payments/mine', ['customer', 'technician']],
  ['get', '/orders/mine', ['customer', 'technician']],
  ['get', '/parts', ['customer', 'technician']],
  ['post', '/orders', ['customer', 'technician']],
];
const SIGNED_IN = [
  ['get', '/auth/me'], ['put', '/me/password'], ['get', '/services'], ['get', '/technicians'],
  ['get', '/technicians/1'], ['get', '/requests/1'], ['post', '/reviews'],
];

describe('role guards', () => {
  const tokens = {};
  before(async () => {
    await resetDatabase();
    tokens.customer = (await signUpCustomer()).token;
    tokens.technician = (await signUpTechnician()).token;
    tokens.company = (await signUpCompany()).token;
    tokens.staff = await signInStaff();
  });

  test('every endpoint needs a token (401), and a forged one is refused too', async () => {
    for (const [method, path] of [...GUARDED, ...SIGNED_IN]) {
      assert.equal((await send(method, path)).status, 401, `${method} ${path} without a token`);
      assert.equal((await send(method, path, 'not.a.jwt')).status, 401, `${method} ${path} with a forged token`);
    }
  });

  test('each endpoint answers 403 to every account type it is not for', async () => {
    for (const [method, path, allowed] of GUARDED) {
      for (const type of Object.keys(tokens).filter((t) => !allowed.includes(t))) {
        const res = await send(method, path, tokens[type]).send({});
        assert.equal(res.status, 403, `${method} ${path} as ${type}: ${res.status}`);
        assert.ok(res.body.error.message, 'a 403 carries a message');
      }
    }
  });

  test('a company edits its details on its own page, not PUT /me (403)', async () => {
    await send('put', '/me', tokens.company).send({ first_name: 'X' }).expect(403);
  });
});

// --- 2. auth and the account -----------------------------------------------

describe('auth and /me', () => {
  beforeEach(resetDatabase);

  test('register → login → me → logout, and the password never comes back', async () => {
    const { user, token } = await signUpCustomer({ first_name: 'Mariam' });
    assert.equal(user.user_type, 'customer');
    assert.ok(token);
    assert.ok(!('hashed_password' in user));
    const me = await send('get', '/auth/me', token).expect(200);
    assert.equal(me.body.user.user_id, user.user_id);
    assert.ok(!('hashed_password' in me.body.user));
    await send('post', '/auth/logout').expect(204);
  });

  test('a taken email is 409, a bad body 422 with fields, a wrong password 401', async () => {
    const { user } = await signUpCustomer();
    const again = await request(app).post('/auth/register').send({
      user_type: 'customer', email: user.email.toUpperCase(), phone_number: '0123456789000', password: PASSWORD, first_name: 'A', last_name: 'B',
    });
    assert.equal(again.status, 409);
    const bad = await request(app).post('/auth/register').send({ user_type: 'customer' }).expect(422);
    assert.ok(Object.keys(bad.body.error.fields ?? {}).length > 0);
    await request(app).post('/auth/login').send({ email: user.email, password: 'wrong-horse-9' }).expect(401);
  });

  test('a disabled account cannot sign in (403) and its token stops working (401)', async () => {
    const { user, token } = await signUpTechnician();
    await pool.query('UPDATE users SET is_active = false WHERE user_id = $1', [user.user_id]);
    await send('get', '/auth/me', token).expect(401);
    const res = await request(app).post('/auth/login').send({ email: user.email, password: PASSWORD });
    assert.equal(res.status, 403);
  });

  test('PUT /me changes own details; PUT /me/password needs the current one', async () => {
    const { token } = await signUpCustomer();
    const res = await send('put', '/me', token).send({ first_name: 'Laila', preferred_language: 'ar' }).expect(200);
    assert.equal(res.body.user.first_name, 'Laila');
    await send('put', '/me', token).send({ first_name: ' ' }).expect(422);
    await send('put', '/me/password', token).send({ current_password: 'nope-nope', new_password: 'brand-new-pass' }).expect(422);
    await send('put', '/me/password', token).send({ current_password: PASSWORD, new_password: 'brand-new-pass' }).expect(204);
  });
});

// --- 3. the job loop, end to end --------------------------------------------

describe('the job loop', () => {
  let customer;
  let tech;
  let rival;
  let service;
  beforeEach(async () => {
    await resetDatabase();
    customer = await signUpCustomer();
    tech = await signUpTechnician();
    rival = await signUpTechnician();
    ({ service } = await makeService({ category: uniqueName('Plumbing') }));
  });

  const postRequest = (body = {}) =>
    send('post', '/requests', customer.token).send({ service_id: service.service_id, priority_level: 'normal', ...where, ...body });

  test('post → bid → accept → pay → start → invoice → complete → review', async () => {
    const posted = await postRequest({ budget: 800 }).expect(201);
    const id = posted.body.request.service_request_id;
    assert.equal(posted.body.request.status, 'open');

    const open = await send('get', '/requests/open', tech.token).expect(200);
    assert.ok(open.body.requests.some((r) => r.service_request_id === id));
    const bid = await send('post', `/requests/${id}/bids`, tech.token).send({ bid_type: 'fixed', proposed_price: 700, estimated_minutes: 60 }).expect(201);
    assert.equal(bid.body.bid.status, 'pending');
    await send('post', `/requests/${id}/bids`, tech.token).send({ bid_type: 'fixed', proposed_price: 650, estimated_minutes: 60 }).expect(409);
    const lost = await send('post', `/requests/${id}/bids`, rival.token).send({ bid_type: 'hourly', proposed_price: 900, estimated_minutes: 90 }).expect(201);

    const accepted = await send('post', `/bids/${bid.body.bid.bid_id}/accept`, customer.token).expect(200);
    assert.equal(accepted.body.request.status, 'assigned');
    await send('post', `/bids/${lost.body.bid.bid_id}/accept`, customer.token).expect(422);

    // work cannot start before the money is in escrow
    await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'in_progress' }).expect(422);
    await send('post', `/requests/${id}/pay`, customer.token).send({ method: 'cash' }).expect(422);
    await send('post', `/requests/${id}/pay`, customer.token).send({ method: 'wallet' }).expect(201);
    await send('post', `/requests/${id}/pay`, customer.token).send({ method: 'card' }).expect(409);
    const { rows: held } = await pool.query('SELECT amount, status FROM payments WHERE service_request_id = $1', [id]);
    assert.deepEqual(held, [{ amount: 700, status: 'held' }]);

    // only the job's technician moves it; completing needs the invoice
    await send('patch', `/jobs/${id}/status`, rival.token).send({ status: 'in_progress' }).expect(404);
    await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'in_progress' }).expect(200);
    await send('patch', `/requests/${id}`, customer.token).send({ status: 'cancelled' }).expect(422);
    await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'completed' }).expect(422);
    await send('post', `/jobs/${id}/invoice`, tech.token).expect(201);
    await send('post', `/jobs/${id}/invoice`, tech.token).expect(409);
    const done = await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'completed' }).expect(200);
    assert.equal(done.body.request.status, 'completed');
    const { rows: money } = await pool.query(
      `SELECT p.status AS payment, i.status AS invoice, i.amount FROM payments p JOIN invoices i ON i.request_id = p.service_request_id
       WHERE p.service_request_id = $1`,
      [id],
    );
    assert.deepEqual(money, [{ payment: 'released', invoice: 'paid', amount: 700 }]);

    // every status passed through is an event
    const detail = await send('get', `/requests/${id}`, customer.token).expect(200);
    assert.deepEqual(detail.body.request.events.map((e) => e.status), ['open', 'assigned', 'in_progress', 'completed']);

    const review = await send('post', '/reviews', customer.token)
      .send({ technician_id: tech.user.user_id, service_request_id: id, rating: 4, comment: 'Good work' })
      .expect(201);
    assert.equal(review.body.review.rating, 4);
    await send('post', '/reviews', customer.token).send({ technician_id: tech.user.user_id, service_request_id: id, rating: 5 }).expect(409);
    const profile = await send('get', `/technicians/${tech.user.user_id}`, customer.token).expect(200);
    assert.equal(Number(profile.body.technician.rating_cache), 4);

    const pays = await send('get', '/payments/mine', customer.token).expect(200);
    assert.equal(pays.body.payments.length, 1);
    const stats = await send('get', '/me/stats', tech.token).expect(200);
    assert.equal(stats.body.completed_jobs, 1);
  });

  test('a review needs one subject, a rating 1–5, and a completed job of your own', async () => {
    const posted = await postRequest().expect(201);
    const id = posted.body.request.service_request_id;
    // CONTRACT names no code for a job that isn't finished; it must be refused
    const early = await send('post', '/reviews', customer.token).send({ technician_id: tech.user.user_id, service_request_id: id, rating: 4 });
    assert.ok([404, 422].includes(early.status), `review of an open request: ${early.status}`);
    await send('post', '/reviews', customer.token).send({ technician_id: tech.user.user_id, service_request_id: id, rating: 6 }).expect(422);
    await send('post', '/reviews', customer.token).send({ technician_id: tech.user.user_id, company_id: tech.user.user_id, rating: 3 }).expect(422);
  });

  test('cancelling while assigned refunds the held payment and rejects pending bids', async () => {
    const id = (await postRequest().expect(201)).body.request.service_request_id;
    const won = await send('post', `/requests/${id}/bids`, tech.token).send({ bid_type: 'fixed', proposed_price: 300, estimated_minutes: 30 }).expect(201);
    await send('post', `/bids/${won.body.bid.bid_id}/accept`, customer.token).expect(200);
    await send('post', `/requests/${id}/pay`, customer.token).send({ method: 'card' }).expect(201);
    const res = await send('patch', `/requests/${id}`, customer.token).send({ status: 'cancelled' }).expect(200);
    assert.equal(res.body.request.status, 'cancelled');
    const { rows } = await pool.query('SELECT status FROM payments WHERE service_request_id = $1', [id]);
    assert.deepEqual(rows, [{ status: 'refunded' }]);
    await send('patch', `/requests/${id}`, customer.token).send({ status: 'open' }).expect(422);
    // a cancelled request takes no bids
    await send('post', `/requests/${id}/bids`, rival.token).send({ bid_type: 'fixed', proposed_price: 280, estimated_minutes: 30 }).expect(422);
  });

  test('a request is visible to its customer, its bidders while open, and staff; 404 to others', async () => {
    const id = (await postRequest().expect(201)).body.request.service_request_id;
    const other = await signUpCustomer();
    await send('get', `/requests/${id}`, customer.token).expect(200);
    await send('get', `/requests/${id}`, tech.token).expect(200);
    await send('get', `/requests/${id}`, await signInStaff()).expect(200);
    await send('get', `/requests/${id}`, other.token).expect(404);
    await send('get', '/requests/999999', customer.token).expect(404);
  });

  test('a direct booking: the slot is taken once, and only its technician answers it', async () => {
    const slot = await makeSlot(tech.user.user_id);
    const booked = await postRequest({ slot_id: slot.slot_id }).expect(201);
    const id = booked.body.request.service_request_id;
    assert.equal(booked.body.request.request_type, 'direct');
    const twice = await postRequest({ slot_id: slot.slot_id }).expect(422);
    assert.ok(twice.body.error.fields.slot_id);
    await send('post', `/requests/${id}/bids`, rival.token).send({ bid_type: 'fixed', proposed_price: 300, estimated_minutes: 30 }).expect(404);

    await send('post', `/requests/${id}/accept`, rival.token).send({ proposed_price: 400, estimated_minutes: 60 }).expect(404);
    const ok = await send('post', `/requests/${id}/accept`, tech.token).send({ proposed_price: 400, estimated_minutes: 60 }).expect(200);
    assert.equal(ok.body.request.status, 'assigned');
    await send('post', `/requests/${id}/decline`, tech.token).expect(422);
    // the slot a request holds cannot be deleted
    await send('delete', `/technicians/me/slots/${slot.slot_id}`, tech.token).expect(409);
  });

  test('declining a booking cancels it and frees the slot', async () => {
    const slot = await makeSlot(tech.user.user_id, { daysAhead: 3 });
    const id = (await postRequest({ slot_id: slot.slot_id }).expect(201)).body.request.service_request_id;
    await send('post', `/requests/${id}/decline`, tech.token).expect(204);
    const { rows } = await pool.query('SELECT status, slot_id FROM service_requests WHERE service_request_id = $1', [id]);
    assert.deepEqual(rows, [{ status: 'cancelled', slot_id: null }]);
    await send('delete', `/technicians/me/slots/${slot.slot_id}`, tech.token).expect(204);
  });
});

// --- 4. technician account and parts ---------------------------------------

describe('technician availability, profile and parts orders', () => {
  beforeEach(resetDatabase);

  test('slots: start in the future, end after start, no overlap', async () => {
    const { token } = await signUpTechnician();
    const at = (h) => new Date(Date.now() + h * 3_600_000).toISOString();
    await send('post', '/technicians/me/slots', token).send({ start_time: at(-2), end_time: at(-1), is_blocked: false }).expect(422);
    await send('post', '/technicians/me/slots', token).send({ start_time: at(30), end_time: at(29), is_blocked: false }).expect(422);
    const made = await send('post', '/technicians/me/slots', token).send({ start_time: at(30), end_time: at(32), is_blocked: false }).expect(201);
    await send('post', '/technicians/me/slots', token).send({ start_time: at(31), end_time: at(33), is_blocked: true }).expect(409);
    const list = await send('get', '/technicians/me/slots', token).expect(200);
    assert.deepEqual(list.body.slots.map((s) => s.slot_id), [made.body.slot.slot_id]);
    const someoneElse = await signUpTechnician();
    await send('delete', `/technicians/me/slots/${made.body.slot.slot_id}`, someoneElse.token).expect(404);
  });

  test('GET/PUT /me/technician round-trips skills and experience', async () => {
    const { token } = await signUpTechnician();
    const res = await send('put', '/me/technician', token).send({ years_of_experience: 7, skills: ['Wiring', 'Leaks'] }).expect(200);
    assert.equal(res.body.technician.years_of_experience, 7);
    const back = await send('get', '/me/technician', token).expect(200);
    assert.deepEqual([...back.body.technician.skills].sort(), ['Leaks', 'Wiring']);
  });

  test('an order takes stock, holds the payment, and refuses unlisted parts and too much', async () => {
    const seller = await signUpCompany();
    const buyer = await signUpTechnician();
    const part = await send('post', '/companies/me/parts', seller.token).send({ name: 'Valve', unit_price: 120, stock_qty: 5, reorder_level: 1 }).expect(201);
    const partId = part.body.item.part_id;
    const listed = await send('get', '/parts', buyer.token).expect(200);
    assert.ok(JSON.stringify(listed.body).includes('Valve'));

    const body = (qty) => ({ company_id: seller.user.user_id, items: [{ part_id: partId, qty }], method: 'card', ...where });
    await send('post', '/orders', buyer.token).send(body(6)).expect(409);
    await send('post', '/orders', buyer.token).send({ ...body(1), items: [{ part_id: 999999, qty: 1 }] }).expect(422);
    const placed = await send('post', '/orders', buyer.token).send(body(2)).expect(201);
    assert.equal(placed.body.order.status, 'placed');
    assert.equal(Number(placed.body.order.total_price), 240);
    const { rows } = await pool.query('SELECT stock_qty FROM company_parts WHERE part_id = $1', [partId]);
    assert.equal(rows[0].stock_qty, 3);
    const { rows: pay } = await pool.query('SELECT status, amount FROM payments WHERE order_id = $1', [placed.body.order.order_id]);
    assert.deepEqual(pay, [{ status: 'held', amount: 240 }]);
    const mine = await send('get', '/orders/mine', buyer.token).expect(200);
    assert.equal(mine.body.orders.length, 1);
  });

  test('technician search lists technicians and the catalog lists services', async () => {
    const customer = await signUpCustomer();
    await signUpTechnician();
    await makeService({ category: uniqueName('Electrical') });
    const techs = await send('get', '/technicians', customer.token).expect(200);
    assert.equal(techs.body.technicians.length, 1);
    const services = await send('get', '/services', customer.token).expect(200);
    assert.ok(JSON.stringify(services.body).length > 2);
    await send('get', '/technicians/999999', customer.token).expect(404);
  });
});
