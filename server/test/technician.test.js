// The technician lane (PLAN.md §7 W6): availability, professional profile,
// browsing and bidding, answering bookings, running the job, invoicing,
// parts and orders, stats. docs/api/CONTRACT.md "Technician" and "Parts and
// orders". Smoke coverage for this lane; the graded peer suite is Youssef's
// (PLAN.md §10.3, D-084).

import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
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
const patch = (path, token) => request(app).patch(path).set(bearer(token));
const del = (path, token) => request(app).delete(path).set(bearer(token));
const put = (path, token) => request(app).put(path).set(bearer(token));

async function postedRequest() {
  const customer = await signUpCustomer();
  const { service } = await makeService();
  const created = await post('/requests', customer.token)
    .send({
      service_id: service.service_id,
      priority_level: 'normal',
      location_governorate: 'Cairo',
      location_street: '12 Tahrir St',
    })
    .expect(201);
  return { customer, service, requestId: created.body.request.service_request_id };
}

const futureSlot = (daysAhead = 2, hour = 9) => {
  const start = new Date(Date.now() + daysAhead * 86_400_000);
  start.setUTCHours(hour, 0, 0, 0);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  return { start_time: start.toISOString(), end_time: end.toISOString() };
};

describe('availability slots', () => {
  test('creates, lists (with the booking on it) and deletes a slot', async () => {
    const tech = await signUpTechnician();
    const customer = await signUpCustomer();
    const { service } = await makeService();

    const created = await post('/technicians/me/slots', tech.token)
      .send({ ...futureSlot(2), is_blocked: false })
      .expect(201);
    assert.equal(created.body.slot.request, null);

    const booked = await post('/requests', customer.token)
      .send({
        service_id: service.service_id,
        priority_level: 'normal',
        location_governorate: 'Cairo',
        location_street: '12 Tahrir St',
        slot_id: created.body.slot.slot_id,
      })
      .expect(201);

    const listed = await get('/technicians/me/slots', tech.token).expect(200);
    const mine = listed.body.slots.find((s) => s.slot_id === created.body.slot.slot_id);
    assert.equal(mine.request.service_request_id, booked.body.request.service_request_id);
    assert.equal(mine.request.customer.user_id, customer.user.user_id);

    // A booked slot cannot be deleted (C10).
    await del(`/technicians/me/slots/${created.body.slot.slot_id}`, tech.token).expect(409);

    const free = await post('/technicians/me/slots', tech.token)
      .send(futureSlot(4))
      .expect(201);
    await del(`/technicians/me/slots/${free.body.slot.slot_id}`, tech.token).expect(204);
  });

  test('refuses overlaps, past starts and inverted ranges with named fields', async () => {
    const tech = await signUpTechnician();
    const first = futureSlot(2);

    await post('/technicians/me/slots', tech.token).send(first).expect(201);

    const overlap = await post('/technicians/me/slots', tech.token)
      .send({ ...futureSlot(2, 10) })
      .expect(409);
    assert.ok(overlap.body.error.fields.start_time);

    const past = await post('/technicians/me/slots', tech.token)
      .send({ ...futureSlot(-1) })
      .expect(422);
    assert.ok(past.body.error.fields.start_time);

    const inverted = await post('/technicians/me/slots', tech.token)
      .send({ start_time: futureSlot(5).start_time, end_time: futureSlot(5, 7).end_time })
      .expect(422);
    assert.ok(inverted.body.error.fields.end_time);
  });

  test('a customer gets 403; deleting another technician\'s slot gets 404', async () => {
    const tech = await signUpTechnician();
    const other = await signUpTechnician();
    const customer = await signUpCustomer();

    await get('/technicians/me/slots', customer.token).expect(403);
    await post('/technicians/me/slots', customer.token).send(futureSlot()).expect(403);

    const mine = await post('/technicians/me/slots', tech.token).send(futureSlot()).expect(201);
    await del(`/technicians/me/slots/${mine.body.slot.slot_id}`, other.token).expect(404);
  });
});

describe('GET/PUT /me/technician', () => {
  test('reads and replaces the professional profile', async () => {
    const tech = await signUpTechnician();

    const read = await get('/me/technician', tech.token).expect(200);
    assert.equal(read.body.technician.years_of_experience, 6);
    assert.deepEqual(read.body.technician.skills.sort(), ['Electrical', 'Plumbing']);

    const updated = await put('/me/technician', tech.token)
      .send({
        years_of_experience: 9,
        bio: 'Twenty years on the tools.',
        skills: ['Plumbing', 'plumbing', 'Heating'],
        qualifications: [],
      })
      .expect(200);

    assert.equal(updated.body.technician.years_of_experience, 9);
    assert.equal(updated.body.technician.bio, 'Twenty years on the tools.');
    assert.deepEqual(updated.body.technician.skills.sort(), ['Heating', 'Plumbing']);
    assert.deepEqual(updated.body.technician.qualifications, []);
  });

  test('a customer gets 403', async () => {
    const customer = await signUpCustomer();
    await get('/me/technician', customer.token).expect(403);
    await put('/me/technician', customer.token).send({ years_of_experience: 3 }).expect(403);
  });

  test('toggling is_active false keeps the profile readable, hides slots, blocks search, bids, and direct bookings', async () => {
    const tech = await signUpTechnician();
    const { customer, requestId } = await postedRequest();
    const slot = await makeSlot(tech.user.user_id);
    const { service } = await makeService();

    const paused = await put('/me/technician', tech.token)
      .send({ is_active: false })
      .expect(200);
    assert.equal(paused.body.technician.is_active, false);

    // Profile stays readable (not 404), but hides free slots.
    const profile = await get(`/technicians/${tech.user.user_id}`, customer.token).expect(200);
    assert.equal(profile.body.technician.is_active, false);
    assert.deepEqual(profile.body.slots, []);

    // Excluded from search.
    const search = await get('/technicians', customer.token).expect(200);
    assert.ok(!search.body.technicians.some((t) => t.user_id === tech.user.user_id));

    // Cannot bid while paused.
    await post(`/requests/${requestId}/bids`, tech.token)
      .send({ bid_type: 'fixed', proposed_price: 750, estimated_minutes: 90 })
      .expect(422);

    // Cannot be directly booked on a slot while paused.
    await post('/requests', customer.token)
      .send({
        service_id: service.service_id,
        priority_level: 'normal',
        location_governorate: 'Cairo',
        location_street: '12 Tahrir St',
        slot_id: slot.slot_id,
      })
      .expect(422);

    // Toggling back on restores search visibility, slots, and bidding.
    const resumed = await put('/me/technician', tech.token)
      .send({ is_active: true })
      .expect(200);
    assert.equal(resumed.body.technician.is_active, true);

    const profileBack = await get(`/technicians/${tech.user.user_id}`, customer.token).expect(200);
    assert.ok(profileBack.body.slots.some((s) => s.slot_id === slot.slot_id));

    const searchBack = await get('/technicians', customer.token).expect(200);
    assert.ok(searchBack.body.technicians.some((t) => t.user_id === tech.user.user_id));

    await post(`/requests/${requestId}/bids`, tech.token)
      .send({ bid_type: 'fixed', proposed_price: 750, estimated_minutes: 90 })
      .expect(201);
  });
});

describe('open requests and bidding', () => {
  test('lists posted work with my_bid, and accepts a first bid', async () => {
    const { requestId } = await postedRequest();
    const tech = await signUpTechnician();

    const open = await get('/requests/open', tech.token).expect(200);
    const row = open.body.requests.find((r) => r.service_request_id === requestId);
    assert.ok(row);
    assert.equal(row.my_bid, null);
    assert.equal(row.location_street, null);

    const bid = await post(`/requests/${requestId}/bids`, tech.token)
      .send({ bid_type: 'fixed', proposed_price: 750, estimated_minutes: 90 })
      .expect(201);
    assert.equal(bid.body.bid.status, 'pending');
    assert.equal(bid.body.bid.technician.user_id, tech.user.user_id);

    const again = await get('/requests/open', tech.token).expect(200);
    const mine = again.body.requests.find((r) => r.service_request_id === requestId);
    assert.equal(mine.my_bid.bid_id, bid.body.bid.bid_id);
  });

  test('refuses a second bid (409), a bid on a direct booking (404) and bad values (422)', async () => {
    const { customer, requestId } = await postedRequest();
    const tech = await signUpTechnician();
    const body = { bid_type: 'fixed', proposed_price: 750, estimated_minutes: 90 };

    await post(`/requests/${requestId}/bids`, tech.token).send(body).expect(201);
    await post(`/requests/${requestId}/bids`, tech.token).send(body).expect(409);

    const bad = await post(`/requests/${requestId}/bids`, tech.token)
      .send({ bid_type: 'fixed', proposed_price: 0, estimated_minutes: 90 })
      .expect(422);
    assert.ok(bad.body.error.fields.proposed_price);

    const { service } = await makeService();
    const slot = await makeSlot(tech.user.user_id);
    const direct = await post('/requests', customer.token)
      .send({
        service_id: service.service_id,
        priority_level: 'normal',
        location_governorate: 'Cairo',
        location_street: '12 Tahrir St',
        slot_id: slot.slot_id,
      })
      .expect(201);
    await post(`/requests/${direct.body.request.service_request_id}/bids`, tech.token)
      .send(body)
      .expect(404);

    await post(`/requests/${requestId}/bids`, customer.token).send(body).expect(403);
  });
});

describe('answering a direct booking', () => {
  async function directBooking() {
    const customer = await signUpCustomer();
    const tech = await signUpTechnician();
    const { service } = await makeService();
    const slot = await makeSlot(tech.user.user_id);
    const created = await post('/requests', customer.token)
      .send({
        service_id: service.service_id,
        priority_level: 'normal',
        location_governorate: 'Cairo',
        location_street: '12 Tahrir St',
        slot_id: slot.slot_id,
      })
      .expect(201);
    return { customer, tech, requestId: created.body.request.service_request_id };
  }

  test('accepting records the price as the accepted bid, so escrow can be paid', async () => {
    const { customer, tech, requestId } = await directBooking();

    const accepted = await post(`/requests/${requestId}/accept`, tech.token)
      .send({ proposed_price: 800, estimated_minutes: 120 })
      .expect(200);
    assert.equal(accepted.body.request.status, 'assigned');
    assert.equal(accepted.body.request.accepted_price, 800);

    const paid = await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'card' })
      .expect(201);
    assert.equal(paid.body.request.payment.amount, 800);

    await post(`/requests/${requestId}/accept`, tech.token)
      .send({ proposed_price: 900, estimated_minutes: 60 })
      .expect(422);
  });

  test('declining cancels and frees the slot; the wrong technician gets 404', async () => {
    const { customer, tech, requestId } = await directBooking();
    const other = await signUpTechnician();

    await post(`/requests/${requestId}/accept`, other.token)
      .send({ proposed_price: 800, estimated_minutes: 60 })
      .expect(404);

    await post(`/requests/${requestId}/decline`, tech.token).expect(204);

    const detail = await get(`/requests/${requestId}`, customer.token).expect(200);
    assert.equal(detail.body.request.status, 'cancelled');
    assert.equal(detail.body.request.slot, null);

    // The slot is freed, so the booking is no longer this technician's (404,
    // as in the fake API's myJob check); answering twice after accepting is 422.
    await post(`/requests/${requestId}/accept`, tech.token)
      .send({ proposed_price: 800, estimated_minutes: 60 })
      .expect(404);
  });
});

describe('running the job: start, invoice, complete', () => {
  test('the full spine through the endpoints', async () => {
    const { customer, requestId } = await postedRequest();
    const tech = await signUpTechnician();
    const other = await signUpTechnician();

    const bid = await post(`/requests/${requestId}/bids`, tech.token)
      .send({ bid_type: 'fixed', proposed_price: 750, estimated_minutes: 90 })
      .expect(201);
    await post(`/bids/${bid.body.bid.bid_id}/accept`, customer.token).expect(200);

    // Cannot start before escrow is funded.
    await patch(`/jobs/${requestId}/status`, tech.token)
      .send({ status: 'in_progress' })
      .expect(422);

    await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'card' })
      .expect(201);

    const started = await patch(`/jobs/${requestId}/status`, tech.token)
      .send({ status: 'in_progress' })
      .expect(200);
    assert.equal(started.body.request.status, 'in_progress');

    // Another technician cannot touch this job.
    await patch(`/jobs/${requestId}/status`, other.token)
      .send({ status: 'completed' })
      .expect(404);

    // Cannot complete before invoicing.
    await patch(`/jobs/${requestId}/status`, tech.token)
      .send({ status: 'completed' })
      .expect(422);

    const invoiced = await post(`/jobs/${requestId}/invoice`, tech.token).expect(201);
    assert.equal(invoiced.body.request.invoice.amount, 750);
    assert.equal(invoiced.body.request.invoice.status, 'submitted');

    await post(`/jobs/${requestId}/invoice`, tech.token).expect(409);

    const done = await patch(`/jobs/${requestId}/status`, tech.token)
      .send({ status: 'completed' })
      .expect(200);
    assert.equal(done.body.request.status, 'completed');
    assert.equal(done.body.request.payment.status, 'released');
    assert.equal(done.body.request.invoice.status, 'paid');
  });
});

describe('parts and orders', () => {
  async function supplierWithPart({ stock = 5, price = 100, listed = true } = {}) {
    const company = await signUpCompany({ company_type: 'supplier_only' });
    const { rows: parts } = await pool.query(
      'INSERT INTO parts (name) VALUES ($1) RETURNING *',
      [uniqueName('Part')],
    );
    await pool.query(
      `INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty, is_listed)
       VALUES ($1, $2, $3, $4, $5)`,
      [company.user.user_id, parts[0].part_id, price, stock, listed],
    );
    return { company, part: parts[0] };
  }

  test('lists listed supplier parts and filters by q; hides unlisted and non-supplier rows', async () => {
    const customer = await signUpCustomer();
    const { part } = await supplierWithPart();
    await supplierWithPart({ listed: false });
    const workshop = await signUpCompany({ company_type: 'technician_only' });
    await pool.query(
      `INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty, is_listed)
       VALUES ($1, $2, 10, 3, true)`,
      [workshop.user.user_id, part.part_id],
    );

    const all = await get('/parts', customer.token).expect(200);
    const found = all.body.items.filter((i) => i.part_id === part.part_id);
    assert.equal(found.length, 1);
    assert.equal(found[0].unit_price, 100);

    const byName = await get(`/parts?q=${encodeURIComponent(part.name)}`, customer.token).expect(200);
    assert.ok(byName.body.items.some((i) => i.part_id === part.part_id));

    const byCompany = await get(
      `/parts?q=${encodeURIComponent(found[0].company.company_name)}`,
      customer.token,
    ).expect(200);
    assert.ok(byCompany.body.items.length >= 1);

    await get('/parts', workshop.token).expect(403);
  });

  test('places an order: stock taken, payment held, total from the lines', async () => {
    const customer = await signUpCustomer();
    const { company, part } = await supplierWithPart({ stock: 5, price: 100 });

    const placed = await post('/orders', customer.token)
      .send({
        company_id: company.user.user_id,
        items: [{ part_id: part.part_id, qty: 2 }],
        location_governorate: 'Cairo',
        location_street: '12 Tahrir St',
        method: 'cash',
      })
      .expect(201);

    assert.equal(placed.body.order.total_price, 200);
    assert.equal(placed.body.order.payment.status, 'held');
    assert.equal(placed.body.order.items[0].unit_price_at_order, 100);

    const parts = await get('/parts', customer.token).expect(200);
    const row = parts.body.items.find((i) => i.part_id === part.part_id);
    assert.equal(row.stock_qty, 3);
  });

  test('refuses unlisted lines (422), over-stock (409) and a non-supplier (422)', async () => {
    const customer = await signUpCustomer();
    const { company, part } = await supplierWithPart({ stock: 2 });
    const orderBody = (overrides = {}) => ({
      company_id: company.user.user_id,
      items: [{ part_id: part.part_id, qty: 1 }],
      location_governorate: 'Cairo',
      location_street: '12 Tahrir St',
      method: 'card',
      ...overrides,
    });

    const over = await post('/orders', customer.token)
      .send(orderBody({ items: [{ part_id: part.part_id, qty: 9 }] }))
      .expect(409);
    assert.match(over.body.error.message, /has only 2/);

    const { rows: others } = await pool.query(
      'INSERT INTO parts (name) VALUES ($1) RETURNING part_id',
      [uniqueName('Foreign part')],
    );
    await post('/orders', customer.token)
      .send(orderBody({ items: [{ part_id: others[0].part_id, qty: 1 }] }))
      .expect(422);

    const workshop = await signUpCompany({ company_type: 'technician_only' });
    await post('/orders', customer.token)
      .send(orderBody({ company_id: workshop.user.user_id }))
      .expect(422);

    const staffSide = await signUpCompany();
    await post('/orders', staffSide.token).send(orderBody()).expect(403);
  });
});

describe('GET /me/stats', () => {
  test('counts jobs, bids and escrow the way the mock computes them', async () => {
    const { customer, requestId } = await postedRequest();
    const tech = await signUpTechnician();

    const bid = await post(`/requests/${requestId}/bids`, tech.token)
      .send({ bid_type: 'fixed', proposed_price: 750, estimated_minutes: 90 })
      .expect(201);
    await post(`/bids/${bid.body.bid.bid_id}/accept`, customer.token).expect(200);
    await post(`/requests/${requestId}/pay`, customer.token)
      .send({ method: 'card' })
      .expect(201);
    await patch(`/jobs/${requestId}/status`, tech.token)
      .send({ status: 'in_progress' })
      .expect(200);

    const midStats = await get('/me/stats', tech.token).expect(200);
    assert.equal(midStats.body.active_jobs, 1);
    assert.equal(midStats.body.completed_jobs, 0);
    assert.equal(midStats.body.in_escrow, 750);
    assert.equal(midStats.body.bids_sent, 1);
    assert.equal(midStats.body.bids_won, 1);
    assert.equal(midStats.body.months.length, 6);

    await post(`/jobs/${requestId}/invoice`, tech.token).expect(201);
    await patch(`/jobs/${requestId}/status`, tech.token)
      .send({ status: 'completed' })
      .expect(200);

    const stats = await get('/me/stats', tech.token).expect(200);
    assert.equal(stats.body.completed_jobs, 1);
    assert.equal(stats.body.active_jobs, 0);
    assert.equal(stats.body.earned, 750);
    assert.equal(stats.body.in_escrow, 0);
    const thisMonth = stats.body.months[5];
    assert.equal(thisMonth.jobs, 1);
    assert.equal(thisMonth.earned, 750);

    await get('/me/stats', customer.token).expect(403);
  });
});
