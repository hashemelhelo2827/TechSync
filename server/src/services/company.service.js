// Company functionalities 2-7 and C1-C5 (docs/api/CONTRACT.md "Company",
// PLAN.md §4 "Company"). Every rule and message mirrors the fake API's
// `client/src/mocks/handlers/company.js`, so the client behaves the same on
// either side.

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, forbidden, notFound, unprocessable } from '../utils/errors.js';
import { paymentBonuses } from './views.js';

const SELLS = ['supplier_only', 'both'];
const EMPLOYS = ['technician_only', 'both'];
const COMPANY_TYPES = ['technician_only', 'supplier_only', 'both'];
// D-035: placed -> shipped | cancelled, shipped -> delivered.
const ORDER_STEPS = { placed: ['shipped', 'cancelled'], shipped: ['delivered'] };

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const clean = (v) => (blank(v) ? null : String(v).trim());
const money = (v) => Math.round(Number(v) * 100) / 100;
const isCount = (v) =>
  !blank(v) && typeof v !== 'boolean' && Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 1_000_000;
const isMoney = (v) =>
  !blank(v) && typeof v !== 'boolean' && Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) <= 10_000_000;

/** The caller's companies row, or 403 when the company does not do this. */
export async function companyOf(user, needs, db = pool) {
  const { rows } = await db.query('SELECT * FROM companies WHERE user_id = $1', [user.user_id]);
  const company = rows[0];
  if (!company) throw forbidden('Only company accounts can do this.');
  if (needs === 'sells' && !SELLS.includes(company.company_type)) {
    throw forbidden('Only companies that sell spare parts have an inventory and orders.');
  }
  if (needs === 'employs' && !EMPLOYS.includes(company.company_type)) {
    throw forbidden('Only companies that employ technicians can link them.');
  }
  return company;
}

// Active companies that employ technicians (for technician join requests, D-118).
export async function listEmployers() {
  const { rows } = await pool.query(
    `SELECT c.user_id, c.company_name, c.business_category, u.address_governorate
     FROM companies c JOIN users u ON u.user_id = c.user_id
     WHERE u.is_active AND c.company_type IN ('technician_only', 'both')
     ORDER BY c.company_name, c.user_id`,
  );
  return { companies: rows };
}

// Public company directory with pg_trgm typo-tolerant search (D-123).
export async function listPublicCompanies(query = {}) {
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const governorate =
    typeof query.governorate === 'string' && query.governorate.trim()
      ? query.governorate.trim()
      : null;
  const conditions = ['u.is_active'];
  const values = [];
  if (q) {
    values.push(q);
    const p = `$${values.length}`;
    conditions.push(`(
      c.company_name ILIKE '%' || ${p} || '%'
      OR word_similarity(${p}, c.company_name) >= 0.35
      OR coalesce(c.business_category, '') ILIKE '%' || ${p} || '%'
      OR word_similarity(${p}, coalesce(c.business_category, '')) >= 0.35
    )`);
  }
  if (governorate) {
    values.push(governorate);
    conditions.push(`u.address_governorate = $${values.length}`);
  }
  const { rows } = await pool.query(
    `SELECT c.user_id, c.company_name, c.company_type, c.business_category, c.website,
            u.address_governorate, u.bio, u.is_verified, u.created_at,
            (SELECT count(*)::int FROM technicians t JOIN users tu ON tu.user_id = t.user_id
             WHERE t.company_id = c.user_id AND t.is_active AND tu.is_active) AS technician_count,
            (SELECT count(*)::int FROM technician_slots ts
             JOIN technicians t ON t.user_id = ts.technician_id
             JOIN users tu ON tu.user_id = t.user_id
             WHERE t.company_id = c.user_id AND t.is_active AND tu.is_active
               AND NOT ts.is_blocked AND ts.start_time > now()
               AND NOT EXISTS (SELECT 1 FROM service_requests r WHERE r.slot_id = ts.slot_id)) AS free_slots_count,
            (SELECT count(*)::int FROM company_parts cp
             WHERE cp.company_id = c.user_id AND cp.is_listed AND cp.stock_qty > 0) AS parts_count,
            (SELECT round(avg(r.rating)::numeric, 2) FROM reviews r WHERE r.company_id = c.user_id) AS rating_avg,
            (SELECT count(*)::int FROM reviews r WHERE r.company_id = c.user_id) AS review_count
     FROM companies c
     JOIN users u ON u.user_id = c.user_id
     WHERE ${conditions.join(' AND ')}
     ORDER BY rating_avg DESC NULLS LAST, technician_count DESC, c.company_name`,
    values,
  );
  return { companies: rows };
}

// Public company profile for customers/users to inspect, chat with, and book services (D-123).
export async function getPublicCompany(id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) throw notFound('No company with that id.');
  const { rows } = await pool.query(
    `SELECT c.user_id, c.company_name, c.company_type, c.business_category, c.website,
            u.first_name, u.last_name, u.address_governorate, u.address_city, u.bio, u.is_verified, u.created_at,
            (SELECT round(avg(r.rating)::numeric, 2) FROM reviews r WHERE r.company_id = c.user_id) AS rating_avg,
            (SELECT count(*)::int FROM reviews r WHERE r.company_id = c.user_id) AS review_count
     FROM companies c
     JOIN users u ON u.user_id = c.user_id
     WHERE c.user_id = $1 AND u.is_active`,
    [numId],
  );
  if (!rows[0]) throw notFound('No company with that id.');
  const [techs, parts, reviews] = await Promise.all([
    pool.query(
      `SELECT u.user_id, u.first_name, u.last_name, u.address_governorate, u.is_verified,
              t.years_of_experience, t.rating_cache,
              coalesce((SELECT array_agg(skill ORDER BY skill) FROM technician_skills s WHERE s.technician_id = t.user_id), '{}') AS skills,
              (SELECT min(ts.start_time) FROM technician_slots ts
               WHERE ts.technician_id = t.user_id AND NOT ts.is_blocked AND ts.start_time > now()
                 AND NOT EXISTS (SELECT 1 FROM service_requests r WHERE r.slot_id = ts.slot_id)) AS next_free_slot
       FROM technicians t JOIN users u ON u.user_id = t.user_id
       WHERE t.company_id = $1 AND t.is_active AND u.is_active
       ORDER BY t.rating_cache DESC NULLS LAST, u.user_id`,
      [numId],
    ),
    pool.query(
      `SELECT p.part_id, p.name, p.brand, p.model_number, cp.unit_price, cp.stock_qty
       FROM company_parts cp JOIN parts p ON p.part_id = cp.part_id
       WHERE cp.company_id = $1 AND cp.is_listed
       ORDER BY p.name`,
      [numId],
    ),
    pool.query(
      `SELECT r.review_id, r.rating, r.comment, r.review_date,
              jsonb_build_object('user_id', u.user_id, 'user_type', u.user_type, 'first_name', u.first_name, 'last_name', u.last_name) AS reviewer
       FROM reviews r JOIN users u ON u.user_id = r.reviewer_id
       WHERE r.company_id = $1
       ORDER BY r.review_date DESC, r.review_id DESC`,
      [numId],
    ),
  ]);
  return {
    company: rows[0],
    technicians: techs.rows,
    parts: parts.rows,
    reviews: reviews.rows,
  };
}

// --- profile ---------------------------------------------------------------

async function profile(userId, db = pool) {
  const { rows } = await db.query(
    'SELECT u.*, c.* FROM users u JOIN companies c ON c.user_id = u.user_id WHERE u.user_id = $1',
    [userId],
  );
  const { hashed_password: _hidden, ...company } = rows[0];
  return company;
}

export async function getProfile(user) {
  await companyOf(user);
  return { company: await profile(user.user_id) };
}

const COMPANY_KEYS = ['company_name', 'company_type', 'registration_number', 'tax_number', 'website', 'business_category', 'owner_first_name', 'owner_last_name'];
const USER_KEYS = ['first_name', 'last_name', 'phone_number', 'address_governorate', 'address_district', 'address_city', 'address_street', 'bio'];
const REQUIRED = ['company_name', 'company_type', 'registration_number', 'tax_number', 'owner_first_name', 'owner_last_name', 'first_name', 'last_name', 'phone_number'];
const TAKEN = [
  ['company_name', 'A company with this name is already on TechSync.'],
  ['registration_number', 'This registration number is already registered.'],
  ['tax_number', 'This tax number is already registered.'],
  ['website', 'Another company already uses this website.'],
];

export async function updateProfile(user, body) {
  await companyOf(user);
  return withTransaction(async (client) => {
    const fields = {};
    for (const key of REQUIRED) if (key in body && blank(body[key])) fields[key] = 'Required.';
    if ('company_type' in body && !COMPANY_TYPES.includes(body.company_type)) {
      fields.company_type = 'Choose what your company does.';
    } else if ('company_type' in body) {
      const nextSells = SELLS.includes(body.company_type);
      const nextEmploys = EMPLOYS.includes(body.company_type);
      if (!nextSells) {
        const { rows: openOrders } = await client.query(
          "SELECT 1 FROM orders WHERE company_id = $1 AND status IN ('placed', 'shipped') LIMIT 1",
          [user.user_id],
        );
        if (openOrders[0]) {
          fields.company_type = 'Finish or cancel your open orders before switching away from selling parts.';
        }
      }
      if (!fields.company_type && !nextEmploys) {
        const { rows: employed } = await client.query(
          'SELECT 1 FROM technicians WHERE company_id = $1 LIMIT 1',
          [user.user_id],
        );
        if (employed[0]) {
          fields.company_type = 'Unlink your technicians before switching away from employing technicians.';
        }
      }
    }
    for (const [key, message] of TAKEN) {
      if (blank(body[key])) continue;
      const { rows } = await client.query(
        `SELECT 1 FROM companies WHERE lower(${key}) = lower($1) AND user_id <> $2`,
        [String(body[key]).trim(), user.user_id],
      );
      if (rows.length) fields[key] ??= message;
    }
    if (!blank(body.phone_number)) {
      const { rows } = await client.query(
        'SELECT 1 FROM users WHERE lower(phone_number) = lower($1) AND user_id <> $2',
        [String(body.phone_number).trim(), user.user_id],
      );
      if (rows.length) fields.phone_number ??= 'An account already uses this phone number.';
    }
    if (Object.keys(fields).length) throw unprocessable('Some details need fixing.', fields);

    const set = (keys, table) => {
      const present = keys.filter((k) => k in body);
      if (!present.length) return null;
      return {
        sql: `UPDATE ${table} SET ${present.map((k, i) => `${k} = $${i + 2}`).join(', ')}${table === 'users' ? ', updated_at = now()' : ''} WHERE user_id = $1`,
        params: [user.user_id, ...present.map((k) => clean(body[k]))],
      };
    };
    const companyUpdate = set(COMPANY_KEYS, 'companies');
    if (companyUpdate) await client.query(companyUpdate.sql, companyUpdate.params);
    const userUpdate = set(USER_KEYS, 'users') ?? {
      sql: 'UPDATE users SET updated_at = now() WHERE user_id = $1',
      params: [user.user_id],
    };
    await client.query(userUpdate.sql, userUpdate.params);
    return { company: await profile(user.user_id, client) };
  });
}

// --- inventory -------------------------------------------------------------

const INVENTORY_ITEM = `
  SELECT p.*, cp.unit_price, cp.stock_qty, cp.reorder_level, cp.is_listed
  FROM company_parts cp JOIN parts p ON p.part_id = cp.part_id`;

async function inventoryItem(db, companyId, partId) {
  const { rows } = await db.query(`${INVENTORY_ITEM} WHERE cp.company_id = $1 AND cp.part_id = $2`, [companyId, partId]);
  return rows[0] ?? null;
}

export async function listInventory(user) {
  const company = await companyOf(user, 'sells');
  const { rows } = await pool.query(`${INVENTORY_ITEM} WHERE cp.company_id = $1 ORDER BY p.name, p.part_id`, [company.user_id]);
  return { items: rows };
}

function inventoryErrors(body, { partial = false } = {}) {
  const fields = {};
  const check = (key, ok, message) => {
    if ((!partial || key in body) && !ok) fields[key] = message;
  };
  check('unit_price', isMoney(body.unit_price), 'Enter a price above zero.');
  check('stock_qty', isCount(body.stock_qty), 'Enter a whole number, zero or more.');
  check('reorder_level', isCount(body.reorder_level), 'Enter a whole number, zero or more.');
  return fields;
}

export async function updateInventory(user, body) {
  const company = await companyOf(user, 'sells');
  const partId = Number(body.part_id);
  if (!Number.isInteger(partId) || !(await inventoryItem(pool, company.user_id, partId))) {
    throw notFound("That part isn't in your inventory.");
  }
  const fields = inventoryErrors(body, { partial: true });
  if (Object.keys(fields).length) throw unprocessable('Some values need fixing.', fields);

  const sets = [];
  const params = [company.user_id, partId];
  const add = (col, value) => {
    params.push(value);
    sets.push(`${col} = $${params.length}`);
  };
  if ('unit_price' in body) add('unit_price', money(body.unit_price));
  if ('stock_qty' in body) add('stock_qty', Number(body.stock_qty));
  if ('reorder_level' in body) add('reorder_level', Number(body.reorder_level));
  if ('is_listed' in body) add('is_listed', Boolean(body.is_listed));
  if (sets.length) {
    await pool.query(`UPDATE company_parts SET ${sets.join(', ')} WHERE company_id = $1 AND part_id = $2`, params);
  }
  // An `active_listings` badge can follow from listing more parts.
  await pool.query('SELECT sp_award_points($1, $2, NULL, NULL)', [company.user_id, 'inventory_changed']);
  return { item: await inventoryItem(pool, company.user_id, partId) };
}

// Parts are shared between companies (report §5 item 13): the same brand and
// model number is the same part, so only the company's own row is added.
export async function addPart(user, body) {
  const company = await companyOf(user, 'sells');
  const fields = inventoryErrors(body);
  if (blank(body.name)) fields.name = 'Enter the part name.';
  if (!blank(body.weight_grams) && !(typeof body.weight_grams !== 'boolean' && Number.isInteger(Number(body.weight_grams)) && Number(body.weight_grams) > 0 && Number(body.weight_grams) <= 1_000_000)) {
    fields.weight_grams = 'Enter the weight in whole grams.';
  }
  if (Object.keys(fields).length) throw unprocessable('Some values need fixing.', fields);

  return withTransaction(async (client) => {
    let partId = null;
    if (!blank(body.brand) && !blank(body.model_number)) {
      const { rows } = await client.query(
        'SELECT part_id FROM parts WHERE lower(brand) = lower($1) AND lower(model_number) = lower($2) ORDER BY part_id LIMIT 1',
        [String(body.brand).trim(), String(body.model_number).trim()],
      );
      partId = rows[0]?.part_id ?? null;
    }
    if (partId != null && (await inventoryItem(client, company.user_id, partId))) {
      throw conflict('This part is already in your inventory.', {
        model_number: 'You already list this brand and model number. Edit it in the inventory instead.',
      });
    }
    if (partId == null) {
      const { rows } = await client.query(
        `INSERT INTO parts (name, colour, weight_grams, brand, model_number)
         VALUES ($1, $2, $3, $4, $5) RETURNING part_id`,
        [String(body.name).trim(), clean(body.colour), blank(body.weight_grams) ? null : Number(body.weight_grams), clean(body.brand), clean(body.model_number)],
      );
      partId = rows[0].part_id;
    }
    await client.query(
      `INSERT INTO company_parts (company_id, part_id, unit_price, stock_qty, reorder_level, is_listed)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [company.user_id, partId, money(body.unit_price), Number(body.stock_qty), Number(body.reorder_level), body.is_listed ?? true],
    );
    await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [company.user_id, 'inventory_changed']);
    return { item: await inventoryItem(client, company.user_id, partId) };
  });
}

// --- orders ----------------------------------------------------------------

async function orderViews(db, orders) {
  if (!orders.length) return [];
  const ids = orders.map((o) => o.order_id);
  const items = await db.query(
    `SELECT i.order_id, i.part_id, p.name, i.qty, i.unit_price_at_order
     FROM order_items i JOIN parts p ON p.part_id = i.part_id
     WHERE i.order_id = ANY($1) ORDER BY i.part_id`,
    [ids],
  );
  const persons = await db.query(
    'SELECT user_id, user_type, first_name, last_name, phone_number FROM users WHERE user_id = ANY($1)',
    [[...new Set(orders.map((o) => o.placed_by_user_id))]],
  );
  const payments = await db.query(
    'SELECT DISTINCT ON (order_id) order_id, payment_id, status, method FROM payments WHERE order_id = ANY($1) ORDER BY order_id, payment_id',
    [ids],
  );
  const bonuses = await paymentBonuses(db, payments.rows.map((p) => p.payment_id));
  const paymentOf = new Map(payments.rows.map((p) => [p.order_id, p]));
  const personOf = new Map(persons.rows.map((p) => [p.user_id, p]));
  return orders.map((o) => {
    const p = paymentOf.get(o.order_id) ?? null;
    return {
      ...o,
      bonus: p ? (bonuses.get(p.payment_id) ?? 0) : 0,
      payment_status: p?.status ?? null,
      payment_method: p?.method ?? null,
      placed_by: personOf.get(o.placed_by_user_id) ?? null,
      items: items.rows.filter((i) => i.order_id === o.order_id).map(({ order_id: _o, ...line }) => line),
    };
  });
}

export async function listOrders(user) {
  const company = await companyOf(user, 'sells');
  const { rows } = await pool.query('SELECT * FROM orders WHERE company_id = $1 ORDER BY order_date DESC, order_id DESC', [company.user_id]);
  return { orders: await orderViews(pool, rows) };
}

// Fulfilment (D-035). The order's payment follows it (D-047): released on
// delivery, with the company's oldest pending payout bonus used on it (D-076);
// refunded on cancellation, which gives the buyer's reward back and returns
// the stock `sp_place_order` took.
export async function moveOrder(user, orderId, status) {
  const company = await companyOf(user, 'sells');
  const id = Number(orderId);
  if (!Number.isInteger(id) || id <= 0) throw notFound("That order isn't one of yours.");
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM orders WHERE order_id = $1 AND company_id = $2 FOR UPDATE',
      [id, company.user_id],
    );
    const order = rows[0];
    if (!order) throw notFound("That order isn't one of yours.");
    if (!(ORDER_STEPS[order.status] ?? []).includes(status)) {
      throw unprocessable(`A ${order.status} order can't be marked ${status}.`);
    }
    if (status === 'shipped' || status === 'delivered') {
      const { rows: pending } = await client.query(
        "SELECT 1 FROM payments WHERE order_id = $1 AND status = 'pending' FOR UPDATE",
        [order.order_id],
      );
      if (pending[0]) {
        throw unprocessable('This order’s payment is still waiting for staff approval.');
      }
    }
    await client.query('UPDATE orders SET status = $2 WHERE order_id = $1', [order.order_id, status]);

    const { rows: live } = await client.query(
      "SELECT * FROM payments WHERE order_id = $1 AND status IN ('pending', 'held') FOR UPDATE",
      [order.order_id],
    );
    const payment = live[0];
    if (payment && payment.status === 'held' && status === 'delivered') {
      await client.query("UPDATE payments SET status = 'released' WHERE payment_id = $1", [payment.payment_id]);
      const { rows: bonus } = await client.query(
        `SELECT r.redemption_id FROM redemptions r JOIN rewards w ON w.reward_id = r.reward_id
         WHERE r.user_id = $1 AND r.status = 'pending' AND w.applies_to = 'payouts'
         ORDER BY r.redeemed_at, r.redemption_id LIMIT 1 FOR UPDATE OF r`,
        [company.user_id],
      );
      if (bonus[0]) {
        await client.query(
          "UPDATE redemptions SET status = 'fulfilled', payment_id = $2 WHERE redemption_id = $1",
          [bonus[0].redemption_id, payment.payment_id],
        );
      }
    }
    if (payment && status === 'cancelled') {
      await client.query("UPDATE payments SET status = 'refunded' WHERE payment_id = $1", [payment.payment_id]);
      await client.query(
        `UPDATE redemptions SET status = 'pending', payment_id = NULL
         WHERE payment_id = $1 AND status = 'fulfilled'
           AND reward_id IN (SELECT reward_id FROM rewards WHERE applies_to <> 'payouts')`,
        [payment.payment_id],
      );
    }
    if (status === 'cancelled') {
      await client.query(
        `UPDATE company_parts cp SET stock_qty = cp.stock_qty + i.qty
         FROM order_items i
         WHERE i.order_id = $1 AND cp.company_id = i.company_id AND cp.part_id = i.part_id`,
        [order.order_id],
      );
    }
    if (status === 'delivered') {
      // `orders_delivered` (the buyer) and `orders_fulfilled` (the company).
      await client.query('SELECT sp_award_points($1, $2, $3, $4)', [order.placed_by_user_id, 'order_delivered', null, null]);
      await client.query('SELECT sp_award_points($1, $2, $3, $4)', [company.user_id, 'order_delivered', null, null]);
    }
    const notifKind = status === 'shipped' ? 'order_shipped' : status === 'delivered' ? 'order_delivered' : status === 'cancelled' ? 'order_cancelled' : null;
    if (notifKind) {
      await client.query(
        'INSERT INTO notifications (user_id, kind, payload) VALUES ($1, $2, $3::jsonb)',
        [order.placed_by_user_id, notifKind, JSON.stringify({ order_id: order.order_id })],
      );
    }
    const { rows: updated } = await client.query('SELECT * FROM orders WHERE order_id = $1', [order.order_id]);
    return { order: (await orderViews(client, updated))[0] };
  });
}

// --- technicians (C2, D-031) ----------------------------------------------

async function technicianViews(db, where, companyId) {
  const { rows } = await db.query(
    `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone_number, u.address_governorate,
            u.is_verified, u.is_active AS user_is_active, u.created_at, t.years_of_experience, t.is_active, t.rating_cache,
            coalesce((SELECT array_agg(skill ORDER BY skill) FROM technician_skills s WHERE s.technician_id = t.user_id), '{}') AS skills
     FROM technicians t JOIN users u ON u.user_id = t.user_id
     WHERE t.${where} = $1 ORDER BY u.user_id`,
    [companyId],
  );
  return rows;
}

export async function listTechnicians(user) {
  const company = await companyOf(user, 'employs');
  return {
    members: await technicianViews(pool, 'company_id', company.user_id),
    requests: await technicianViews(pool, 'pending_company_id', company.user_id),
  };
}

export async function answerTechnician(user, body) {
  const company = await companyOf(user, 'employs');
  const technicianId = Number(body.technician_id);
  const { rows } = await pool.query(
    `SELECT t.user_id, u.is_active AS user_is_active
     FROM technicians t JOIN users u ON u.user_id = t.user_id
     WHERE t.user_id = $1 AND t.pending_company_id = $2`,
    [Number.isInteger(technicianId) ? technicianId : 0, company.user_id],
  );
  if (!rows[0]) throw notFound('This technician has no request waiting for you.');
  if (!['accept', 'decline'].includes(body.decision)) throw unprocessable('Choose accept or decline.');
  if (body.decision === 'accept' && !rows[0].user_is_active) {
    throw conflict('This technician account is deactivated and cannot be accepted.');
  }
  await pool.query(
    `UPDATE technicians
     SET company_id = CASE WHEN $3 THEN $2 ELSE company_id END, pending_company_id = NULL
     WHERE user_id = $1`,
    [technicianId, company.user_id, body.decision === 'accept'],
  );
  await pool.query(
    'INSERT INTO notifications (user_id, kind, payload) VALUES ($1, $2, $3::jsonb)',
    [
      technicianId,
      body.decision === 'accept' ? 'company_request_accepted' : 'company_request_declined',
      JSON.stringify({ company_id: company.user_id, company_name: company.company_name }),
    ],
  );
  const view = (await pool.query(
    `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone_number, u.address_governorate,
            u.is_verified, u.is_active AS user_is_active, u.created_at, t.years_of_experience, t.is_active, t.rating_cache,
            coalesce((SELECT array_agg(skill ORDER BY skill) FROM technician_skills s WHERE s.technician_id = t.user_id), '{}') AS skills
     FROM technicians t JOIN users u ON u.user_id = t.user_id WHERE t.user_id = $1`,
    [technicianId],
  )).rows[0];
  return { technician: view, decision: body.decision };
}

// Pick the nearest free future slot of another active technician in the same company
// (preferring the request's governorate). If no colleague has a pre-created free slot,
// pick the least-busy active colleague and allocate a guaranteed non-overlapping slot
// so company jobs are never dropped as long as another technician is in the team (D-127).
export async function pickOrCreateCompanySlot(client, companyId, excludeTechId, governorate) {
  const { rows: nextSlots } = await client.query(
    `SELECT ts.slot_id, ts.technician_id
     FROM technician_slots ts
     JOIN technicians t ON t.user_id = ts.technician_id
     JOIN users u ON u.user_id = t.user_id
     WHERE t.company_id = $1 AND t.user_id <> $2
       AND t.is_active AND u.is_active
       AND NOT ts.is_blocked AND ts.start_time > now()
       AND NOT EXISTS (SELECT 1 FROM service_requests r2 WHERE r2.slot_id = ts.slot_id)
     ORDER BY
       CASE WHEN $3::text IS NOT NULL AND lower(coalesce(u.address_governorate, '')) = lower($3) THEN 0 ELSE 1 END,
       ts.start_time ASC
     LIMIT 1
     FOR UPDATE OF ts`,
    [companyId, excludeTechId, governorate ?? null],
  );
  if (nextSlots[0]) return nextSlots[0];

  const { rows: colleagues } = await client.query(
    `SELECT t.user_id AS technician_id
     FROM technicians t
     JOIN users u ON u.user_id = t.user_id
     WHERE t.company_id = $1 AND t.user_id <> $2 AND t.is_active AND u.is_active
     ORDER BY
       CASE WHEN $3::text IS NOT NULL AND lower(coalesce(u.address_governorate, '')) = lower($3) THEN 0 ELSE 1 END,
       (SELECT count(*) FROM service_requests r2
        WHERE r2.status IN ('open', 'assigned', 'in_progress')
          AND r2.slot_id IN (SELECT slot_id FROM technician_slots WHERE technician_id = t.user_id)) ASC,
       t.user_id ASC
     LIMIT 1`,
    [companyId, excludeTechId, governorate ?? null],
  );
  if (!colleagues[0]) return null;

  const techId = colleagues[0].technician_id;
  const { rows: bounds } = await client.query(
    `SELECT GREATEST(coalesce(max(end_time), now()), date_trunc('hour', now()) + interval '2 hours') AS base_time
     FROM technician_slots WHERE technician_id = $1`,
    [techId],
  );
  const { rows: created } = await client.query(
    `INSERT INTO technician_slots (technician_id, start_time, end_time, is_blocked)
     VALUES ($1, $2::timestamptz + interval '1 hour', $2::timestamptz + interval '3 hours', false)
     RETURNING slot_id, technician_id`,
    [techId, bounds[0].base_time],
  );
  return created[0];
}

// Reassign a leaving/dismissed technician's active company jobs to another
// active technician in the same company, preferring the request's governorate (D-127).
export async function reassignCompanyTechnicianJobs(client, companyId, leavingTechId) {
  const { rows: jobs } = await client.query(
    `SELECT r.service_request_id, r.status, r.location_governorate, r.slot_id
     FROM service_requests r
     WHERE r.status IN ('open', 'assigned', 'in_progress')
       AND (
         r.slot_id IN (SELECT slot_id FROM technician_slots WHERE technician_id = $1)
         OR EXISTS (
           SELECT 1 FROM bids b
           WHERE b.request_id = r.service_request_id AND b.technician_id = $1 AND b.status = 'accepted'
         )
       )
     FOR UPDATE OF r`,
    [leavingTechId],
  );
  let reassigned = 0;
  let unassigned = 0;
  for (const job of jobs) {
    const target = await pickOrCreateCompanySlot(client, companyId, leavingTechId, job.location_governorate);
    if (target) {
      await client.query(
        `UPDATE service_requests SET slot_id = $2, request_type = 'direct' WHERE service_request_id = $1`,
        [job.service_request_id, target.slot_id],
      );
      await client.query(
        `DELETE FROM bids WHERE request_id = $1 AND technician_id = $2 AND status <> 'accepted'`,
        [job.service_request_id, target.technician_id],
      );
      await client.query(
        `UPDATE bids SET technician_id = $2 WHERE request_id = $1 AND technician_id = $3 AND status = 'accepted'`,
        [job.service_request_id, target.technician_id, leavingTechId],
      );
      await client.query(
        `UPDATE payments SET payee_technician_id = $2
         WHERE service_request_id = $1 AND status IN ('pending', 'held')`,
        [job.service_request_id, target.technician_id],
      );
      await client.query(
        `UPDATE invoices SET technician_id = $2
         WHERE request_id = $1 AND status <> 'paid'`,
        [job.service_request_id, target.technician_id],
      );
      await client.query(
        `INSERT INTO notifications (user_id, kind, payload)
         VALUES ($1, 'booking_reassigned', $3::jsonb), ($2, 'booking_reassigned', $3::jsonb)`,
        [
          target.technician_id,
          companyId,
          JSON.stringify({ service_request_id: job.service_request_id, technician_id: target.technician_id }),
        ],
      );
      reassigned += 1;
    } else {
      // Refund any pending/held payment and restore redemption BEFORE rejecting the
      // accepted bid (T2 locks payments once no valid accepted bid remains).
      const { rows: livePay } = await client.query(
        `UPDATE payments SET status = 'refunded'
         WHERE service_request_id = $1 AND status IN ('pending', 'held')
         RETURNING payment_id`,
        [job.service_request_id],
      );
      for (const lp of livePay) {
        await client.query(
          `UPDATE redemptions SET status = 'pending', payment_id = NULL
           WHERE payment_id = $1 AND status = 'fulfilled'`,
          [lp.payment_id],
        );
      }
      await client.query(
        `DELETE FROM invoices WHERE request_id = $1 AND status <> 'paid'`,
        [job.service_request_id],
      );
      await client.query(
        `UPDATE service_requests SET slot_id = NULL, request_type = 'posted', status = 'open'
         WHERE service_request_id = $1`,
        [job.service_request_id],
      );
      await client.query(
        `UPDATE bids SET status = 'rejected' WHERE request_id = $1 AND technician_id = $2 AND status = 'accepted'`,
        [job.service_request_id, leavingTechId],
      );
      await client.query(
        `INSERT INTO request_events (request_id, status, actor_user_id)
         VALUES ($1, 'open', $2)`,
        [job.service_request_id, companyId],
      );
      await client.query(
        `INSERT INTO notifications (user_id, kind, payload)
         SELECT r.customer_id, 'booking_declined', jsonb_build_object('service_request_id', r.service_request_id)
         FROM service_requests r WHERE r.service_request_id = $1`,
        [job.service_request_id],
      );
      unassigned += 1;
    }
  }
  return { reassigned, unassigned };
}

// Dismiss/unlink a technician from the company so they become a freelancer again (D-117, D-127).
export async function removeTechnician(user, id) {
  const company = await companyOf(user, 'employs');
  const technicianId = Number(id);
  if (!Number.isInteger(technicianId) || technicianId <= 0) {
    throw notFound('That technician does not work for your company.');
  }
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT user_id FROM technicians WHERE user_id = $1 AND company_id = $2 FOR UPDATE',
      [technicianId, company.user_id],
    );
    if (!rows[0]) throw notFound('That technician does not work for your company.');
    const summary = await reassignCompanyTechnicianJobs(client, company.user_id, technicianId);
    await client.query('UPDATE technicians SET company_id = NULL WHERE user_id = $1', [technicianId]);
    await client.query(
      `INSERT INTO notifications (user_id, kind, payload)
       VALUES ($1, 'removed_from_company', $2::jsonb)`,
      [technicianId, JSON.stringify({ company_id: company.user_id, company_name: company.company_name })],
    );
    return summary;
  });
}

// Service requests assigned to any technician working for this company (D-127).
export async function listRequests(user) {
  const company = await companyOf(user, 'employs');
  const { rows } = await pool.query(
    `SELECT r.service_request_id, r.status, r.request_type, r.priority_level,
            r.location_governorate, r.location_street, r.budget, r.created_at,
            s.name AS service_name,
            jsonb_build_object('user_id', cu.user_id, 'user_type', cu.user_type, 'first_name', cu.first_name, 'last_name', cu.last_name, 'phone_number', cu.phone_number) AS customer,
            jsonb_build_object('user_id', tu.user_id, 'user_type', tu.user_type, 'first_name', tu.first_name, 'last_name', tu.last_name, 'address_governorate', tu.address_governorate) AS technician,
            CASE WHEN ts.slot_id IS NULL THEN NULL
                 ELSE jsonb_build_object('slot_id', ts.slot_id, 'start_time', ts.start_time, 'end_time', ts.end_time)
            END AS slot,
            (SELECT b.proposed_price FROM bids b WHERE b.request_id = r.service_request_id AND b.status = 'accepted' LIMIT 1) AS accepted_price,
            (SELECT p.status FROM payments p WHERE p.service_request_id = r.service_request_id ORDER BY p.payment_id DESC LIMIT 1) AS payment_status,
            coalesce((
              SELECT jsonb_agg(jsonb_build_object('status', e.status, 'happened_at', e.happened_at) ORDER BY e.happened_at, e.event_id)
              FROM request_events e WHERE e.request_id = r.service_request_id
            ), '[]'::jsonb) AS events
     FROM service_requests r
     JOIN services s ON s.service_id = r.service_id
     JOIN users cu ON cu.user_id = r.customer_id
     LEFT JOIN technician_slots ts ON ts.slot_id = r.slot_id
     JOIN technicians t ON t.user_id = coalesce(
       (SELECT b.technician_id FROM bids b WHERE b.request_id = r.service_request_id AND b.status = 'accepted' LIMIT 1),
       ts.technician_id
     )
     JOIN users tu ON tu.user_id = t.user_id
     WHERE t.company_id = $1
     ORDER BY r.created_at DESC, r.service_request_id DESC`,
    [company.user_id],
  );
  return { requests: rows };
}

// --- reviews (C4) and sales (7) -------------------------------------------

export async function listReviews(user) {
  const company = await companyOf(user);
  const sells = SELLS.includes(company.company_type);
  const employs = EMPLOYS.includes(company.company_type);
  const { rows } = await pool.query(
    `SELECT r.review_id, r.rating, r.comment, r.review_date, r.order_id,
            jsonb_build_object('user_id', w.user_id, 'user_type', w.user_type,
                               'first_name', w.first_name, 'last_name', w.last_name) AS reviewer,
            CASE
              WHEN r.company_id = $1 THEN jsonb_build_object('type', 'company', 'id', $1::bigint, 'name', $2::text)
              WHEN t.user_id IS NOT NULL THEN jsonb_build_object('type', 'technician', 'id', t.user_id, 'name', tu.first_name || ' ' || tu.last_name)
              ELSE jsonb_build_object('type', 'part', 'id', p.part_id, 'name', p.name)
            END AS subject
     FROM reviews r
     JOIN users w ON w.user_id = r.reviewer_id
     LEFT JOIN technicians t ON $4::boolean AND t.user_id = r.technician_id AND t.company_id = $1
     LEFT JOIN users tu ON tu.user_id = t.user_id
     LEFT JOIN orders o ON o.order_id = r.order_id
     LEFT JOIN parts p ON $3::boolean AND p.part_id = r.part_id
       AND (r.order_id IS NULL OR o.company_id = $1)
       AND EXISTS (SELECT 1 FROM company_parts cp WHERE cp.company_id = $1 AND cp.part_id = r.part_id)
     WHERE r.company_id = $1 OR t.user_id IS NOT NULL OR p.part_id IS NOT NULL
     ORDER BY r.review_date DESC, r.review_id DESC`,
    [company.user_id, company.company_name, sells, employs],
  );
  return { reviews: rows };
}

export async function sales(user) {
  const company = await companyOf(user, 'sells');
  const { rows: months } = await pool.query(
    `WITH m AS (
       SELECT to_char(d, 'YYYY-MM') AS month
       FROM generate_series(date_trunc('month', now() AT TIME ZONE 'UTC') - interval '5 months',
                            date_trunc('month', now() AT TIME ZONE 'UTC'), interval '1 month') AS d)
     SELECT m.month,
            coalesce(sum(o.total_price), 0)::numeric AS revenue,
            count(o.order_id)::int AS orders
     FROM m
     LEFT JOIN orders o ON o.company_id = $1 AND o.status IN ('shipped', 'delivered')
       AND to_char(o.order_date AT TIME ZONE 'UTC', 'YYYY-MM') = m.month
     GROUP BY m.month ORDER BY m.month`,
    [company.user_id],
  );
  const { rows: top } = await pool.query(
    `SELECT i.part_id, p.name, sum(i.qty)::int AS qty, sum(i.qty * i.unit_price_at_order)::numeric AS revenue
     FROM order_items i
     JOIN orders o ON o.order_id = i.order_id
     JOIN parts p ON p.part_id = i.part_id
     WHERE o.company_id = $1 AND o.status IN ('shipped', 'delivered')
       AND o.order_date >= (date_trunc('month', now() AT TIME ZONE 'UTC') - interval '5 months') AT TIME ZONE 'UTC'
     GROUP BY i.part_id, p.name
     ORDER BY revenue DESC, i.part_id LIMIT 5`,
    [company.user_id],
  );
  return {
    months: months.map((m) => ({ ...m, revenue: money(m.revenue) })),
    top_parts: top.map((t) => ({ ...t, revenue: money(t.revenue) })),
  };
}
