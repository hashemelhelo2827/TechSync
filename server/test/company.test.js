// The company lane (PLAN.md §4 "Company"): profile, inventory, parts,
// fulfilment, technicians, reviews, sales. docs/api/CONTRACT.md "Company".
// Lane-owner coverage; the graded peer suite is routes.youssef.test.js
// (PLAN.md §10.3 row 4a, D-084).

import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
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
const put = (path, token) => request(app).put(path).set(bearer(token));
const patch = (path, token) => request(app).patch(path).set(bearer(token));

const where = {
  location_governorate: 'Cairo',
  location_street: '1 Nile St',
};

async function sellerWithPart(overrides = {}) {
  const seller = await signUpCompany(overrides);
  const created = await post('/companies/me/parts', seller.token)
    .send({
      name: 'Pressure valve',
      brand: uniqueName('Brand'),
      model_number: uniqueName('PV'),
      unit_price: 100,
      stock_qty: 10,
      reorder_level: 2,
    })
    .expect(201);
  return { seller, item: created.body.item };
}

async function placeOrder(buyer, seller, item, qty = 3) {
  const res = await post('/orders', buyer.token)
    .send({ company_id: seller.user.user_id, items: [{ part_id: item.part_id, qty }], method: 'card', ...where })
    .expect(201);
  return res.body.order;
}

describe('account gates', () => {
  test('only companies, and only the right company_type, get in', async () => {
    const customer = await signUpCustomer();
    const fixers = await signUpCompany({ company_type: 'technician_only' });
    const supplier = await signUpCompany({ company_type: 'supplier_only' });

    await get('/companies/me', customer.token).expect(403);
    const noInventory = await get('/companies/me/inventory', fixers.token).expect(403);
    assert.equal(noInventory.body.error.message, 'Only companies that sell spare parts have an inventory and orders.');
    await get('/companies/me/sales', fixers.token).expect(403);
    await get('/companies/me/technicians', supplier.token).expect(403);
    await get('/companies/me/technicians', fixers.token).expect(200);
    await request(app).get('/companies/me').expect(401);
  });
});

describe('profile', () => {
  test('reads and edits the users and companies rows, never the hash', async () => {
    const co = await signUpCompany();
    const read = await get('/companies/me', co.token).expect(200);
    assert.equal(read.body.company.company_name, co.payload.company_name);
    assert.equal('hashed_password' in read.body.company, false);

    const edited = await put('/companies/me', co.token)
      .send({ bio: 'Valves and pumps', website: '  ', address_governorate: 'Giza', company_type: 'supplier_only' })
      .expect(200);
    assert.equal(edited.body.company.bio, 'Valves and pumps');
    assert.equal(edited.body.company.website, null);
    assert.equal(edited.body.company.company_type, 'supplier_only');
  });

  test('refuses blanks and values another company holds, as field errors', async () => {
    const first = await signUpCompany();
    const second = await signUpCompany();
    const res = await put('/companies/me', second.token)
      .send({ company_name: first.payload.company_name.toUpperCase(), owner_last_name: '', company_type: 'shop' })
      .expect(422);
    assert.deepEqual(Object.keys(res.body.error.fields).sort(), ['company_name', 'company_type', 'owner_last_name']);
  });
});

describe('inventory and parts', () => {
  test('a part with the same brand and model is shared; listing it twice is 409', async () => {
    const { seller, item } = await sellerWithPart();
    const other = await signUpCompany({ company_type: 'supplier_only' });

    const shared = await post('/companies/me/parts', other.token)
      .send({ name: 'Any name', brand: item.brand.toLowerCase(), model_number: item.model_number, unit_price: 90, stock_qty: 1, reorder_level: 0 })
      .expect(201);
    assert.equal(shared.body.item.part_id, item.part_id);
    assert.equal(shared.body.item.unit_price, 90);

    const again = await post('/companies/me/parts', seller.token)
      .send({ name: 'Valve', brand: item.brand, model_number: item.model_number, unit_price: 1, stock_qty: 1, reorder_level: 0 })
      .expect(409);
    assert.ok(again.body.error.fields.model_number);
  });

  test('bad values name their fields', async () => {
    const co = await signUpCompany();
    const res = await post('/companies/me/parts', co.token)
      .send({ name: ' ', unit_price: 0, stock_qty: -1, reorder_level: 1.5, weight_grams: 'heavy' })
      .expect(422);
    assert.deepEqual(Object.keys(res.body.error.fields).sort(), ['name', 'reorder_level', 'stock_qty', 'unit_price', 'weight_grams']);
  });

  test('edits one part, rounding the price to two decimals', async () => {
    const { seller, item } = await sellerWithPart();
    const res = await put('/companies/me/inventory', seller.token)
      .send({ part_id: item.part_id, unit_price: 12.345, is_listed: false })
      .expect(200);
    assert.equal(res.body.item.unit_price, 12.35);
    assert.equal(res.body.item.is_listed, false);
    assert.equal(res.body.item.stock_qty, 10);

    await put('/companies/me/inventory', seller.token).send({ part_id: 999999, stock_qty: 1 }).expect(404);
    await put('/companies/me/inventory', seller.token).send({ part_id: item.part_id, stock_qty: -1 }).expect(422);
    const list = await get('/companies/me/inventory', seller.token).expect(200);
    assert.equal(list.body.items.length, 1);
  });
});

describe('fulfilment', () => {
  test('placed -> shipped -> delivered releases the payment', async () => {
    const { seller, item } = await sellerWithPart();
    const buyer = await signUpCustomer();
    const order = await placeOrder(buyer, seller, item);

    const skip = await patch(`/companies/me/orders/${order.order_id}`, seller.token).send({ status: 'delivered' }).expect(422);
    assert.equal(skip.body.error.message, "A placed order can't be marked delivered.");
    await patch(`/companies/me/orders/${order.order_id}`, seller.token).send({ status: 'shipped' }).expect(200);
    const done = await patch(`/companies/me/orders/${order.order_id}`, seller.token).send({ status: 'delivered' }).expect(200);
    assert.equal(done.body.order.status, 'delivered');
    assert.equal(done.body.order.placed_by.user_id, buyer.user.user_id);
    assert.deepEqual(done.body.order.items.map((i) => i.qty), [3]);

    const { rows } = await pool.query('SELECT status FROM payments WHERE order_id = $1', [order.order_id]);
    assert.equal(rows[0].status, 'released');

    const other = await signUpCompany();
    await patch(`/companies/me/orders/${order.order_id}`, other.token).send({ status: 'shipped' }).expect(404);
  });

  test('cancelling refunds, returns the stock and gives the reward back', async () => {
    const { seller, item } = await sellerWithPart();
    const buyer = await signUpCustomer();
    const { rows: rewards } = await pool.query(
      "INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock) VALUES ($1, 10, 20, 'orders', 5) RETURNING reward_id",
      [uniqueName('Parts discount')],
    );
    const { rows: redeemed } = await pool.query(
      'INSERT INTO redemptions (user_id, reward_id) VALUES ($1, $2) RETURNING redemption_id',
      [buyer.user.user_id, rewards[0].reward_id],
    );
    const res = await post('/orders', buyer.token)
      .send({ company_id: seller.user.user_id, items: [{ part_id: item.part_id, qty: 4 }], method: 'card', redemption_id: redeemed[0].redemption_id, ...where })
      .expect(201);
    const orderId = res.body.order.order_id;

    await patch(`/companies/me/orders/${orderId}`, seller.token).send({ status: 'cancelled' }).expect(200);
    const pay = await pool.query('SELECT status FROM payments WHERE order_id = $1', [orderId]);
    assert.equal(pay.rows[0].status, 'refunded');
    const stock = await pool.query('SELECT stock_qty FROM company_parts WHERE company_id = $1 AND part_id = $2', [seller.user.user_id, item.part_id]);
    assert.equal(stock.rows[0].stock_qty, 10);
    const red = await pool.query('SELECT status, payment_id FROM redemptions WHERE redemption_id = $1', [redeemed[0].redemption_id]);
    assert.deepEqual(red.rows[0], { status: 'pending', payment_id: null });
  });

  test('delivery uses the oldest pending payout bonus (D-076)', async () => {
    const { seller, item } = await sellerWithPart();
    const buyer = await signUpTechnician();
    const { rows: rewards } = await pool.query(
      "INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock) VALUES ($1, 100, 100, 'payouts', 5) RETURNING reward_id",
      [uniqueName('Payout bonus')],
    );
    await pool.query('INSERT INTO redemptions (user_id, reward_id) VALUES ($1, $2)', [seller.user.user_id, rewards[0].reward_id]);
    const order = await placeOrder(buyer, seller, item, 1);

    await patch(`/companies/me/orders/${order.order_id}`, seller.token).send({ status: 'shipped' }).expect(200);
    const done = await patch(`/companies/me/orders/${order.order_id}`, seller.token).send({ status: 'delivered' }).expect(200);
    assert.equal(done.body.order.bonus, 100);
    const list = await get('/companies/me/orders', seller.token).expect(200);
    assert.equal(list.body.orders[0].bonus, 100);
  });
});

describe('technicians (C2)', () => {
  test('accepting a request moves pending_company_id to company_id', async () => {
    const co = await signUpCompany({ company_type: 'technician_only' });
    const tech = await signUpTechnician({ pending_company_name: co.payload.company_name });

    const before = await get('/companies/me/technicians', co.token).expect(200);
    assert.deepEqual(before.body.requests.map((t) => t.user_id), [tech.user.user_id]);
    assert.deepEqual(before.body.requests[0].skills, ['Electrical', 'Plumbing']);

    await post('/companies/me/technicians', co.token).send({ technician_id: tech.user.user_id, decision: 'maybe' }).expect(422);
    const res = await post('/companies/me/technicians', co.token).send({ technician_id: tech.user.user_id, decision: 'accept' }).expect(200);
    assert.equal(res.body.decision, 'accept');
    await post('/companies/me/technicians', co.token).send({ technician_id: tech.user.user_id, decision: 'accept' }).expect(404);

    const after = await get('/companies/me/technicians', co.token).expect(200);
    assert.deepEqual(after.body.members.map((t) => t.user_id), [tech.user.user_id]);
    assert.equal(after.body.requests.length, 0);
  });

  test('declining only clears the request', async () => {
    const co = await signUpCompany();
    const tech = await signUpTechnician({ pending_company_name: co.payload.company_name });
    await post('/companies/me/technicians', co.token).send({ technician_id: tech.user.user_id, decision: 'decline' }).expect(200);
    const { rows } = await pool.query('SELECT company_id, pending_company_id FROM technicians WHERE user_id = $1', [tech.user.user_id]);
    assert.deepEqual(rows[0], { company_id: null, pending_company_id: null });
  });
});

describe('reviews (C4) and sales (7)', () => {
  test('reviews of the company, its technicians and its parts, with their subject', async () => {
    const { seller, item } = await sellerWithPart();
    const customer = await signUpCustomer();
    await pool.query('INSERT INTO reviews (reviewer_id, rating, company_id) VALUES ($1, 4, $2)', [customer.user.user_id, seller.user.user_id]);
    await pool.query('INSERT INTO reviews (reviewer_id, rating, part_id) VALUES ($1, 5, $2)', [customer.user.user_id, item.part_id]);
    const stranger = await signUpCompany();
    await pool.query('INSERT INTO reviews (reviewer_id, rating, company_id) VALUES ($1, 1, $2)', [customer.user.user_id, stranger.user.user_id]);

    const res = await get('/companies/me/reviews', seller.token).expect(200);
    assert.deepEqual(res.body.reviews.map((r) => r.subject.type).sort(), ['company', 'part']);
    assert.equal(res.body.reviews[0].reviewer.user_id, customer.user.user_id);
  });

  test('six months, every one present; only shipped and delivered orders count', async () => {
    const { seller, item } = await sellerWithPart();
    const buyer = await signUpCustomer();
    const sold = await placeOrder(buyer, seller, item, 2);
    await placeOrder(buyer, seller, item, 1);
    await patch(`/companies/me/orders/${sold.order_id}`, seller.token).send({ status: 'shipped' }).expect(200);

    const res = await get('/companies/me/sales', seller.token).expect(200);
    assert.equal(res.body.months.length, 6);
    const now = res.body.months.at(-1);
    assert.deepEqual(now, { month: new Date().toISOString().slice(0, 7), revenue: 200, orders: 1 });
    assert.deepEqual(res.body.top_parts, [{ part_id: item.part_id, name: 'Pressure valve', qty: 2, revenue: 200 }]);
  });
});
