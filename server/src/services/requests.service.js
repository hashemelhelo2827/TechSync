// The job loop, customer side (Customer functionalities 3, 5, 6, 7;
// docs/api/CONTRACT.md "Job loop"; DECISIONS D-044, D-075): post or book a
// request, track it, cancel it, accept a bid, pay into escrow.
//
// The rules and messages mirror the fake API's handlers/jobs.js, which the
// client was built against. Multi-row writes run in one transaction; the
// procedures (sp_accept_bid) and triggers (T2) re-check the same rules.

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { TECHNICIAN_OF, requestDetail, requestViews, technicianIdFor } from './views.js';

const NO_REQUEST = 'No request with that number.';

function parseId(id, message = NO_REQUEST) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) throw notFound(message);
  return numId;
}

async function loadRequestRow(db, id, { forUpdate = false } = {}) {
  const { rows } = await db.query(
    `SELECT * FROM service_requests WHERE service_request_id = $1${forUpdate ? ' FOR UPDATE' : ''}`,
    [id],
  );
  return rows[0] ?? null;
}

/** A slot that can be booked right now: not blocked, ahead of us, unheld. */
async function findFreeSlot(db, slotId) {
  const { rows } = await db.query(
    `SELECT slot_id FROM technician_slots ts
     WHERE ts.slot_id = $1 AND NOT ts.is_blocked AND ts.start_time > now()
       AND NOT EXISTS (SELECT 1 FROM service_requests WHERE slot_id = ts.slot_id)
     FOR UPDATE OF ts`,
    [slotId],
  );
  return rows[0] ?? null;
}

export async function createRequest(user, body) {
  return withTransaction(async (client) => {
    const fields = {};

    const service = await client.query('SELECT 1 FROM services WHERE service_id = $1', [
      body.service_id,
    ]);
    if (!service.rows[0]) fields.service_id = 'Choose the service you need.';

    let slotId = null;
    if (body.slot_id != null) {
      const slot = await findFreeSlot(client, body.slot_id);
      if (!slot) fields.slot_id = 'That time was just taken. Pick another one.';
      else slotId = slot.slot_id;
    }

    if (Object.keys(fields).length) {
      throw unprocessable('Some details need fixing.', fields);
    }

    const { rows } = await client.query(
      `INSERT INTO service_requests
         (customer_id, service_id, slot_id, request_type, priority_level,
          location_governorate, location_district, location_city, location_street, budget)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        user.user_id,
        body.service_id,
        slotId,
        slotId ? 'direct' : 'posted',
        body.priority_level,
        body.location_governorate,
        body.location_district ?? null,
        body.location_city ?? null,
        body.location_street,
        body.budget ?? null,
      ],
    );

    await client.query(
      "INSERT INTO request_events (request_id, status, actor_user_id) VALUES ($1, 'open', $2)",
      [rows[0].service_request_id, user.user_id],
    );

    return { request: await requestDetail(rows[0], user, client) };
  });
}

export async function listMyRequests(user) {
  const { rows } =
    user.user_type === 'customer'
      ? await pool.query(
          `SELECT * FROM service_requests WHERE customer_id = $1
           ORDER BY created_at DESC, service_request_id DESC`,
          [user.user_id],
        )
      : await pool.query(
          `SELECT * FROM service_requests
           WHERE ${TECHNICIAN_OF} = $1
           ORDER BY created_at DESC, service_request_id DESC`,
          [user.user_id],
        );

  const views = await requestViews(rows);
  return { requests: rows.map((r) => views.summary(r)) };
}

/**
 * One request, for someone entitled to see it: its customer, its technician,
 * any technician while it is open and posted (so they can bid — street hidden),
 * or staff (every bid and the street, D-064). Anyone else gets a 404, so the
 * existence of other people's rows is never leaked.
 */
export async function getRequest(user, id) {
  const requestId = parseId(id);
  const row = await loadRequestRow(pool, requestId);
  if (!row) throw notFound(NO_REQUEST);

  const techId = await technicianIdFor(pool, row);
  const biddable =
    user.user_type === 'technician' && row.status === 'open' && row.request_type === 'posted';

  if (
    row.customer_id !== user.user_id &&
    techId !== user.user_id &&
    !biddable &&
    user.user_type !== 'staff'
  ) {
    throw notFound(NO_REQUEST);
  }

  return { request: await requestDetail(row, user) };
}

/** The customer cancels a request that has not started (mock parity). */
export async function cancelRequest(user, id) {
  const requestId = parseId(id);

  return withTransaction(async (client) => {
    const row = await loadRequestRow(client, requestId, { forUpdate: true });
    if (!row || row.customer_id !== user.user_id) throw notFound(NO_REQUEST);
    if (!['open', 'assigned'].includes(row.status)) {
      throw unprocessable(
        'Work has started, so this request can no longer be cancelled. Contact support.',
      );
    }

    await client.query(
      "UPDATE bids SET status = 'rejected' WHERE request_id = $1 AND status = 'pending'",
      [requestId],
    );

    // A held payment is refunded, and the reward on it goes back to pending
    // (the points are not returned; the reward is — D-075).
    const payment = await client.query(
      `SELECT payment_id FROM payments
       WHERE service_request_id = $1 AND status = 'held'`,
      [requestId],
    );
    if (payment.rows[0]) {
      await client.query("UPDATE payments SET status = 'refunded' WHERE payment_id = $1", [
        payment.rows[0].payment_id,
      ]);
      await client.query(
        `UPDATE redemptions SET status = 'pending', payment_id = NULL
         WHERE payment_id = $1 AND status = 'fulfilled'`,
        [payment.rows[0].payment_id],
      );
    }

    const { rows } = await client.query(
      `UPDATE service_requests SET slot_id = NULL, status = 'cancelled'
       WHERE service_request_id = $1 RETURNING *`,
      [requestId],
    );
    await client.query(
      "INSERT INTO request_events (request_id, status, actor_user_id) VALUES ($1, 'cancelled', $2)",
      [requestId, user.user_id],
    );

    return { request: await requestDetail(rows[0], user, client) };
  });
}

/** Customer functionality 5: accept one bid (`sp_accept_bid`). */
export async function acceptBid(user, bidId) {
  const numId = parseId(bidId, 'No bid with that number.');

  return withTransaction(async (client) => {
    const { rows } = await client.query('SELECT * FROM bids WHERE bid_id = $1', [numId]);
    const bid = rows[0];
    const row = bid ? await loadRequestRow(client, bid.request_id) : null;
    if (!row || row.customer_id !== user.user_id) throw notFound('No bid with that number.');
    if (row.status !== 'open' || bid.status !== 'pending') {
      throw unprocessable('This request already has a technician.');
    }

    await client.query('SELECT sp_accept_bid($1, $2)', [numId, user.user_id]);

    const fresh = await loadRequestRow(client, row.service_request_id);
    return { request: await requestDetail(fresh, user, client) };
  });
}

/**
 * Customer functionality 7: pay the accepted price into escrow (D-044).
 * The payment is created here, at checkout — never at bid acceptance — with
 * the full accepted amount, so T2 holds even when a reward discount applies
 * (D-075): the customer pays amount − discount, the technician is paid in full.
 */
export async function payRequest(user, id, body) {
  const requestId = parseId(id);

  return withTransaction(async (client) => {
    const row = await loadRequestRow(client, requestId, { forUpdate: true });
    if (!row || row.customer_id !== user.user_id) throw notFound(NO_REQUEST);

    const live = await client.query(
      "SELECT 1 FROM payments WHERE service_request_id = $1 AND status <> 'refunded'",
      [requestId],
    );
    if (live.rows[0]) throw conflict('This request is already paid.');
    if (row.status !== 'assigned') {
      throw unprocessable('You can pay once a technician is assigned.');
    }

    // A reward (D-075): the caller's own pending `services` redemption.
    let redemptionId = null;
    if (body.redemption_id != null) {
      const { rows: found } = await client.query(
        `SELECT r.redemption_id, r.status, w.applies_to
         FROM redemptions r
         JOIN rewards w ON w.reward_id = r.reward_id
         WHERE r.redemption_id = $1 AND r.user_id = $2`,
        [body.redemption_id, user.user_id],
      );
      const redemption = found[0];
      let message = null;
      if (!redemption) message = "That reward isn't yours.";
      else if (redemption.status !== 'pending') message = 'That reward has already been used.';
      else if (redemption.applies_to !== 'services')
        message = 'That reward is for parts orders, not services.';
      if (message) throw unprocessable(message, { redemption_id: message });
      redemptionId = redemption.redemption_id;
    }

    const techId = await technicianIdFor(client, row);
    const accepted = await client.query(
      "SELECT proposed_price FROM bids WHERE request_id = $1 AND status = 'accepted'",
      [requestId],
    );
    if (!accepted.rows[0] || techId == null) {
      throw unprocessable('You can pay once a technician is assigned.');
    }

    const { rows: paid } = await client.query(
      `INSERT INTO payments
         (service_request_id, payer_user_id, payee_technician_id, amount, method, status)
       VALUES ($1, $2, $3, $4, $5, 'held')
       RETURNING payment_id`,
      [requestId, user.user_id, techId, accepted.rows[0].proposed_price, body.method],
    );

    if (redemptionId != null) {
      await client.query(
        `UPDATE redemptions SET status = 'fulfilled', payment_id = $2
         WHERE redemption_id = $1 AND user_id = $3 AND status = 'pending'`,
        [redemptionId, paid[0].payment_id, user.user_id],
      );
    }

    const fresh = await loadRequestRow(client, requestId);
    return { request: await requestDetail(fresh, user, client) };
  });
}
