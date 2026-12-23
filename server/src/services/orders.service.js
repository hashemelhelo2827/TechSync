// Parts catalog and placing orders (Technician functionalities 7, 8, and
// customers too, D-078; docs/api/CONTRACT.md "Parts and orders").
//
// `sp_place_order` is the write path; this service pre-checks so each refusal
// carries the sentence the client shows (mock parity), then calls it in one
// transaction. Messages mirror handlers/technician.js.

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { buyerOrder } from './views.js';

const SELLS = ['supplier_only', 'both'];
const METHODS = ['card', 'wallet', 'cash'];

export async function listParts(query, db = pool) {
  const q = typeof query.q === 'string' ? query.q.trim() : '';
  const { rows } = await db.query(
    `SELECT p.*, cp.unit_price, cp.stock_qty,
            jsonb_build_object('user_id', c.user_id, 'company_name', c.company_name) AS company
     FROM company_parts cp
     JOIN parts p ON p.part_id = cp.part_id
     JOIN companies c ON c.user_id = cp.company_id
     JOIN users u ON u.user_id = c.user_id
     WHERE cp.is_listed AND u.is_active AND c.company_type = ANY($1)
       AND ($2 = ''
            OR p.name ILIKE '%' || $2 || '%'
            OR word_similarity($2, p.name) >= 0.35
            OR coalesce(p.brand, '') ILIKE '%' || $2 || '%'
            OR word_similarity($2, coalesce(p.brand, '')) >= 0.35
            OR coalesce(p.model_number, '') ILIKE '%' || $2 || '%'
            OR word_similarity($2, coalesce(p.model_number, '')) >= 0.35
            OR c.company_name ILIKE '%' || $2 || '%'
            OR word_similarity($2, c.company_name) >= 0.35)
     ORDER BY
       CASE WHEN $2 = '' THEN 0
            ELSE -GREATEST(
              word_similarity($2, p.name),
              word_similarity($2, coalesce(p.brand, '')),
              word_similarity($2, coalesce(p.model_number, '')),
              word_similarity($2, c.company_name)
            ) END,
       p.name, cp.unit_price`,
    [SELLS, q],
  );
  return { items: rows };
}

export async function placeOrder(user, body) {
  return withTransaction(async (client) => {
    const { rows: companies } = await client.query(
      `SELECT c.user_id, c.company_name, c.company_type
       FROM companies c JOIN users u ON u.user_id = c.user_id
       WHERE c.user_id = $1 AND u.is_active`,
      [body.company_id],
    );
    const company = companies[0];
    if (!company || !SELLS.includes(company.company_type)) {
      throw unprocessable("That company doesn't sell parts.");
    }

    const lines = Array.isArray(body.items) ? body.items : [];
    if (!lines.length) throw unprocessable('Add at least one part.');

    const fields = {};
    if (!body.location_governorate?.trim()) {
      fields.location_governorate = 'Choose the governorate.';
    }
    if (!body.location_street?.trim()) {
      fields.location_street = 'Enter the street and building.';
    }
    if (!METHODS.includes(body.method)) fields.method = 'Choose how to pay.';

    // A reward (D-075): the buyer's own pending `orders` redemption.
    let redemptionId = null;
    if (body.redemption_id != null) {
      const { rows: found } = await client.query(
        `SELECT r.redemption_id, r.status, w.applies_to
         FROM redemptions r JOIN rewards w ON w.reward_id = r.reward_id
         WHERE r.redemption_id = $1 AND r.user_id = $2`,
        [body.redemption_id, user.user_id],
      );
      const redemption = found[0];
      let message = null;
      if (!redemption) message = "That reward isn't yours.";
      else if (redemption.status !== 'pending') message = 'That reward has already been used.';
      else if (redemption.applies_to !== 'orders')
        message = 'That reward is for services, not parts orders.';
      if (message) fields.redemption_id = message;
      else redemptionId = redemption.redemption_id;
    }

    if (Object.keys(fields).length) {
      throw unprocessable('Some details need fixing.', fields);
    }

    const seenParts = new Set();
    for (const line of lines) {
      const partId = Number(line.part_id);
      if (seenParts.has(partId)) {
        throw unprocessable('Each part can only appear once per order.');
      }
      seenParts.add(partId);
      const { rows: listings } = await client.query(
        `SELECT cp.stock_qty, p.name
         FROM company_parts cp JOIN parts p ON p.part_id = cp.part_id
         WHERE cp.company_id = $1 AND cp.part_id = $2 AND cp.is_listed`,
        [company.user_id, line.part_id],
      );
      const listing = listings[0];
      const name = listing?.name ?? 'A part';
      if (!listing) throw unprocessable(`${name} isn't sold by ${company.company_name}.`);
      if (!Number.isInteger(Number(line.qty)) || Number(line.qty) <= 0) {
        throw unprocessable(`Enter how many of ${name} you need.`);
      }
      if (Number(line.qty) > listing.stock_qty) {
        throw conflict(`${company.company_name} has only ${listing.stock_qty} of ${name} left.`);
      }
    }

    const { rows } = await client.query(
      `SELECT sp_place_order(
         $1, $2, $3::jsonb, $4, $5, $6, $7, $8, $9) AS order_id`,
      [
        user.user_id,
        company.user_id,
        JSON.stringify(lines),
        body.location_governorate,
        body.location_district ?? null,
        body.location_city ?? null,
        body.location_street,
        body.method,
        redemptionId,
      ],
    );

    const ref =
      body.method !== 'cash' && typeof body.reference_number === 'string'
        ? body.reference_number.trim()
        : '';
    if (ref) {
      const { rows: paid } = await client.query(
        `UPDATE payments SET status = 'pending', reference_number = $2
         WHERE order_id = $1 RETURNING payment_id`,
        [rows[0].order_id, ref],
      );
      if (paid[0]) {
        await client.query(
          `INSERT INTO notifications (user_id, kind, payload)
           SELECT s.user_id, 'payment_submitted', jsonb_build_object('payment_id', $1::bigint, 'order_id', $2::bigint)
           FROM staff s JOIN users u ON u.user_id = s.user_id WHERE u.is_active`,
          [paid[0].payment_id, rows[0].order_id],
        );
      }
    }

    const { rows: orders } = await client.query(
      'SELECT * FROM orders WHERE order_id = $1',
      [rows[0].order_id],
    );
    return { order: await buyerOrder(client, orders[0]) };
  });
}

/** Buyer cancels their own `placed` order: refunds payment, restores redemption & stock, notifies company. */
export async function cancelMyOrder(user, id) {
  const orderId = Number(id);
  if (!Number.isInteger(orderId) || orderId <= 0) throw notFound('No order with that number.');

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM orders WHERE order_id = $1 AND placed_by_user_id = $2 FOR UPDATE',
      [orderId, user.user_id],
    );
    const order = rows[0];
    if (!order) throw notFound('No order with that number.');
    if (order.status !== 'placed') {
      throw unprocessable('Only orders that have not shipped yet can be cancelled.');
    }

    const { rows: items } = await client.query(
      'SELECT part_id, qty FROM order_items WHERE order_id = $1',
      [orderId],
    );
    for (const item of items) {
      await client.query(
        'UPDATE company_parts SET stock_qty = stock_qty + $3 WHERE company_id = $1 AND part_id = $2',
        [order.company_id, item.part_id, item.qty],
      );
    }

    const { rows: paid } = await client.query(
      `UPDATE payments SET status = 'refunded'
       WHERE order_id = $1 AND status IN ('pending', 'held')
       RETURNING payment_id`,
      [orderId],
    );
    if (paid[0]) {
      await client.query(
        `UPDATE redemptions SET status = 'pending', payment_id = NULL
         WHERE payment_id = $1 AND status = 'fulfilled'`,
        [paid[0].payment_id],
      );
    }

    const { rows: updated } = await client.query(
      "UPDATE orders SET status = 'cancelled' WHERE order_id = $1 RETURNING *",
      [orderId],
    );
    await client.query(
      `INSERT INTO notifications (user_id, kind, payload)
       VALUES ($1, 'order_cancelled', $2::jsonb)`,
      [order.company_id, JSON.stringify({ order_id: orderId })],
    );

    return { order: await buyerOrder(client, updated[0]) };
  });
}
