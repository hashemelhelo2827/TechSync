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
import { pickOrCreateCompanySlot } from './company.service.js';
import {
  TECHNICIAN_OF,
  loadPersons,
  requestDetail,
  requestViews,
  technicianIdFor,
} from './views.js';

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
    `SELECT ts.slot_id, ts.technician_id, t.company_id
     FROM technician_slots ts
     JOIN technicians t ON t.user_id = ts.technician_id
     JOIN users u ON u.user_id = t.user_id
     WHERE ts.slot_id = $1 AND t.is_active AND u.is_active
       AND NOT ts.is_blocked AND ts.start_time > now()
       AND NOT EXISTS (SELECT 1 FROM service_requests WHERE slot_id = ts.slot_id)
     FOR UPDATE OF ts`,
    [slotId],
  );
  return rows[0] ?? null;
}

/** Auto-pick the earliest free slot of an active technician in a company, preferring the request's governorate (D-123). */
async function findCompanyAutoSlot(db, companyId, governorate) {
  const { rows } = await db.query(
    `SELECT ts.slot_id, ts.technician_id
     FROM technician_slots ts
     JOIN technicians t ON t.user_id = ts.technician_id
     JOIN users u ON u.user_id = t.user_id
     WHERE t.company_id = $1
       AND t.is_active AND u.is_active
       AND NOT ts.is_blocked AND ts.start_time > now()
       AND NOT EXISTS (SELECT 1 FROM service_requests WHERE slot_id = ts.slot_id)
     ORDER BY
       CASE WHEN $2::text IS NOT NULL AND lower(coalesce(u.address_governorate, '')) = lower($2) THEN 0 ELSE 1 END,
       ts.start_time ASC
     LIMIT 1
     FOR UPDATE OF ts`,
    [companyId, governorate ?? null],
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
    let bookedTechnicianId = null;
    let bookedCompanyId = null;
    if (body.slot_id != null && body.company_id != null) {
      fields.slot_id = 'Book either a freelance technician slot or a company, not both.';
    } else if (body.slot_id != null) {
      const slot = await findFreeSlot(client, body.slot_id);
      if (!slot) fields.slot_id = 'That time was just taken. Pick another one.';
      else if (slot.company_id != null) {
        fields.slot_id = 'This technician works for a company. Book through their company instead.';
      } else {
        slotId = slot.slot_id;
        bookedTechnicianId = slot.technician_id;
      }
    } else if (body.company_id != null) {
      const { rows: comp } = await client.query(
        `SELECT c.user_id FROM companies c JOIN users u ON u.user_id = c.user_id
         WHERE c.user_id = $1 AND u.is_active AND c.company_type IN ('technician_only', 'both')`,
        [body.company_id],
      );
      if (!comp[0]) {
        fields.company_id = 'That company does not offer technician services.';
      } else {
        const autoSlot = await findCompanyAutoSlot(client, body.company_id, body.location_governorate);
        if (!autoSlot) {
          throw conflict('No technician at this company has an open slot right now.');
        }
        slotId = autoSlot.slot_id;
        bookedTechnicianId = autoSlot.technician_id;
        bookedCompanyId = body.company_id;
      }
    }

    let assetId = null;
    if (body.asset_id != null) {
      const { rows: assetRows } = await client.query(
        'SELECT asset_id FROM assets WHERE asset_id = $1 AND owner_customer_id = $2',
        [body.asset_id, user.user_id],
      );
      if (!assetRows[0]) fields.asset_id = 'Choose one of your saved vehicles or appliances.';
      else assetId = assetRows[0].asset_id;
    }

    if (Object.keys(fields).length) {
      throw unprocessable('Some details need fixing.', fields);
    }

    const { rows } = await client.query(
      `INSERT INTO service_requests
         (customer_id, asset_id, service_id, slot_id, request_type, priority_level,
          location_governorate, location_district, location_city, location_street, budget)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        user.user_id,
        assetId,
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

    if (bookedTechnicianId != null) {
      const payload = JSON.stringify({ service_request_id: rows[0].service_request_id });
      await client.query(
        `INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'booking_received', $2::jsonb)`,
        [bookedTechnicianId, payload],
      );
      if (bookedCompanyId != null) {
        await client.query(
          `INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'booking_received', $2::jsonb)`,
          [bookedCompanyId, payload],
        );
      }
    }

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

    // A pending or held payment is refunded, and the reward on it goes back to pending
    // (the points are not returned; the reward is — D-075).
    const payment = await client.query(
      `SELECT payment_id FROM payments
       WHERE service_request_id = $1 AND status IN ('pending', 'held')`,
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

    const ref = typeof body.reference_number === 'string' ? body.reference_number.trim() : '';
    const initialStatus = ref ? 'pending' : 'held';
    const { rows: paid } = await client.query(
      `INSERT INTO payments
         (service_request_id, payer_user_id, payee_technician_id, amount, method, status, reference_number)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING payment_id`,
      [requestId, user.user_id, techId, accepted.rows[0].proposed_price, body.method, initialStatus, ref || null],
    );

    if (ref) {
      await client.query(
        `INSERT INTO notifications (user_id, kind, payload)
         SELECT s.user_id, 'payment_submitted', jsonb_build_object('payment_id', $1::bigint, 'service_request_id', $2::bigint)
         FROM staff s JOIN users u ON u.user_id = s.user_id WHERE u.is_active`,
        [paid[0].payment_id, requestId],
      );
    }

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

// ---------------------------------------------------------------------------
// Technician side of the loop (Technician functionalities 4, 5, 6, 9).

/** One bid with its technician cardlet, as the detail and bid responses show it. */
async function bidView(db, bid) {
  const persons = await loadPersons(db, [bid.technician_id]);
  const { rows } = await db.query(
    'SELECT rating_cache, years_of_experience FROM technicians WHERE user_id = $1',
    [bid.technician_id],
  );
  const person = persons.get(bid.technician_id);
  return {
    ...bid,
    technician: person
      ? {
          user_id: person.user_id,
          user_type: person.user_type,
          first_name: person.first_name,
          last_name: person.last_name,
          is_verified: person.is_verified,
          rating_cache: rows[0]?.rating_cache ?? null,
          years_of_experience: rows[0]?.years_of_experience ?? null,
        }
      : null,
  };
}

export async function listOpenRequests(user) {
  const { rows } = await pool.query(
    `SELECT * FROM service_requests
     WHERE status = 'open' AND request_type = 'posted'
     ORDER BY created_at DESC, service_request_id DESC`,
  );
  const views = await requestViews(rows);
  const { rows: myBids } = rows.length
    ? await pool.query(
        'SELECT * FROM bids WHERE request_id = ANY($1) AND technician_id = $2',
        [rows.map((r) => r.service_request_id), user.user_id],
      )
    : { rows: [] };
  const mineByRequest = new Map(myBids.map((b) => [b.request_id, b]));

  return {
    requests: rows.map((r) => ({
      ...views.summary(r, { forOutsider: true }),
      my_bid: mineByRequest.get(r.service_request_id) ?? null,
    })),
  };
}

export async function createBid(user, id, body) {
  const requestId = parseId(id);

  return withTransaction(async (client) => {
    const row = await loadRequestRow(client, requestId, { forUpdate: true });
    if (!row || row.request_type !== 'posted') throw notFound(NO_REQUEST);
    if (row.status !== 'open') throw unprocessable('This request has stopped taking bids.');

    const existing = await client.query(
      'SELECT 1 FROM bids WHERE request_id = $1 AND technician_id = $2',
      [requestId, user.user_id],
    );
    if (existing.rows[0]) throw conflict('You already bid on this request.');

    const { rows: techRows } = await client.query(
      'SELECT is_active FROM technicians WHERE user_id = $1',
      [user.user_id],
    );
    if (!techRows[0]?.is_active) {
      throw unprocessable('Turn on "Taking new work" in your profile before bidding.');
    }

    const { rows } = await client.query(
      `INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [requestId, user.user_id, body.estimated_minutes, body.bid_type, body.proposed_price],
    );

    // The customer hears of each bid (report §2 "notifications ... by bids"; D-106).
    await client.query(
      `INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'bid_received', $2)`,
      [row.customer_id, { service_request_id: requestId, bid_id: rows[0].bid_id }],
    );

    return { bid: await bidView(client, rows[0]) };
  });
}

/** The request behind :id if this technician is on it, or the 404 to send. */
async function myJob(db, user, id) {
  const requestId = parseId(id);
  const row = await loadRequestRow(db, requestId);
  if (!row || (await technicianIdFor(db, row)) !== user.user_id) {
    throw notFound("That job isn't yours.");
  }
  return row;
}

export async function acceptBooking(user, id, body) {
  const requestId = parseId(id);

  return withTransaction(async (client) => {
    const row = await myJob(client, user, requestId);
    if (row.request_type !== 'direct' || row.status !== 'open') {
      throw unprocessable('This booking has already been answered.');
    }

    await client.query('SELECT sp_respond_booking($1, $2, true, $3, $4)', [
      requestId,
      user.user_id,
      body.proposed_price,
      body.estimated_minutes,
    ]);

    const fresh = await loadRequestRow(client, requestId);
    return { request: await requestDetail(fresh, user, client) };
  });
}

export async function declineBooking(user, id) {
  const requestId = parseId(id);

  await withTransaction(async (client) => {
    const row = await myJob(client, user, requestId);
    if (row.request_type !== 'direct' || row.status !== 'open') {
      throw unprocessable('This booking has already been answered.');
    }

    // If the declining technician works for a company, automatically reassign the
    // booking to the nearest available colleague in the same company (D-127).
    const { rows: techRows } = await client.query(
      'SELECT company_id FROM technicians WHERE user_id = $1',
      [user.user_id],
    );
    const companyId = techRows[0]?.company_id ?? null;
    if (companyId != null) {
      const target = await pickOrCreateCompanySlot(client, companyId, user.user_id, row.location_governorate);
      if (target) {
        await client.query(
          'UPDATE service_requests SET slot_id = $2 WHERE service_request_id = $1',
          [requestId, target.slot_id],
        );
        await client.query(
          `INSERT INTO notifications (user_id, kind, payload)
           VALUES ($1, 'booking_reassigned', $3::jsonb), ($2, 'booking_reassigned', $3::jsonb)`,
          [
            target.technician_id,
            companyId,
            JSON.stringify({ service_request_id: requestId, technician_id: target.technician_id }),
          ],
        );
        return;
      }
    }

    await client.query('SELECT sp_respond_booking($1, $2, false, NULL, NULL)', [
      requestId,
      user.user_id,
    ]);
  });
}

/** Start once paid; complete once invoiced (`sp_complete_job`, D-076 inside). */
export async function updateJobStatus(user, id, body) {
  const requestId = parseId(id);

  return withTransaction(async (client) => {
    const row = await myJob(client, user, requestId);

    if (body.status === 'in_progress') {
      if (row.status !== 'assigned') {
        throw unprocessable('Only an assigned job can be started.');
      }
      const held = await client.query(
        "SELECT 1 FROM payments WHERE service_request_id = $1 AND status = 'held'",
        [requestId],
      );
      if (!held.rows[0]) {
        throw unprocessable("The customer hasn't paid into escrow yet. Start once they have.");
      }
      const { rows } = await client.query(
        `UPDATE service_requests SET status = 'in_progress'
         WHERE service_request_id = $1 RETURNING *`,
        [requestId],
      );
      await client.query(
        "INSERT INTO request_events (request_id, status, actor_user_id) VALUES ($1, 'in_progress', $2)",
        [requestId, user.user_id],
      );
      return { request: await requestDetail(rows[0], user, client) };
    }

    // completed
    if (row.status !== 'in_progress') {
      throw unprocessable('Only a job in progress can be completed.');
    }
    const invoice = await client.query(
      'SELECT 1 FROM invoices WHERE request_id = $1',
      [requestId],
    );
    if (!invoice.rows[0]) {
      throw unprocessable('Submit your invoice before completing the job.');
    }

    await client.query('SELECT sp_complete_job($1, $2)', [requestId, user.user_id]);
    const fresh = await loadRequestRow(client, requestId);
    return { request: await requestDetail(fresh, user, client) };
  });
}

/** Technician functionality 9: bill the held escrow amount (C25: one per job). */
export async function createInvoice(user, id) {
  const requestId = parseId(id);

  return withTransaction(async (client) => {
    const row = await myJob(client, user, requestId);

    const existing = await client.query('SELECT 1 FROM invoices WHERE request_id = $1', [
      requestId,
    ]);
    if (existing.rows[0]) throw conflict('This job is already invoiced.');
    if (row.status !== 'in_progress') {
      throw unprocessable('You can invoice a job once you have started it.');
    }

    const held = await client.query(
      "SELECT amount FROM payments WHERE service_request_id = $1 AND status = 'held'",
      [requestId],
    );
    if (!held.rows[0]) {
      throw unprocessable('You can invoice a job once you have started it.');
    }

    await client.query(
      `INSERT INTO invoices (request_id, technician_id, amount)
       VALUES ($1, $2, $3)`,
      [requestId, user.user_id, held.rows[0].amount],
    );

    const fresh = await loadRequestRow(client, requestId);
    return { request: await requestDetail(fresh, user, client) };
  });
}
