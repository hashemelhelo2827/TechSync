// The staff desk: accounts, admins, payments, disputes, audit (PLAN.md §4
// "Staff") and support: tickets, requests, one account (§4 "Support"). One
// staff area serves admin and support alike (D-059). Shapes:
// docs/api/CONTRACT.md "Staff"; rules and messages mirror
// `client/src/mocks/handlers/staff.js`.

import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, forbidden, notFound, unprocessable } from '../utils/errors.js';
import { persons } from './chats.service.js';
import { loadAllUserRows, loadUserRow, toPublicUser } from './user.service.js';
import { paymentBonuses, paymentDiscounts, requestViews } from './views.js';

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const clean = (v) => (blank(v) ? null : String(v).trim());
const words = (s) => String(s).replace('_', ' ');

const DISPUTE_NEXT = { open: ['investigating', 'resolved', 'rejected'], investigating: ['resolved', 'rejected'] };
const TICKET_NEXT = { open: ['in_progress', 'resolved', 'closed'], in_progress: ['resolved', 'closed'], resolved: ['closed'] };

const personOf = (map, id) => (id == null ? null : (map.get(id) ?? null));
const parsePosInt = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : 0; };

// --- accounts -------------------------------------------------------------

/** The list row: the public user, plus a technician's rating and employer, a staff member's desk fields. */
async function listRows(db, rawRows) {
  const techIds = rawRows.filter((r) => r.user_type === 'technician').map((r) => r.user_id);
  const { rows: techs } = await db.query(
    `SELECT t.user_id, t.rating_cache, c.company_name
     FROM technicians t LEFT JOIN companies c ON c.user_id = t.company_id
     WHERE t.user_id = ANY($1)`,
    [techIds],
  );
  const techOf = new Map(techs.map((t) => [t.user_id, t]));
  return rawRows.map((row) => {
    const out = toPublicUser(row);
    if (row.user_type === 'technician') {
      out.rating_cache = techOf.get(row.user_id)?.rating_cache ?? null;
      out.company_name = techOf.get(row.user_id)?.company_name ?? null;
    }
    return out;
  });
}

export async function listUsers(query) {
  const type = typeof query.type === 'string' && query.type ? query.type : null;
  const q = typeof query.q === 'string' ? query.q.trim().toLowerCase() : '';
  const rows = (await loadAllUserRows()).filter((r) => !type || r.user_type === type);
  const users = (await listRows(pool, rows)).filter(
    (u) => !q || [u.first_name, u.last_name, u.email, u.phone_number, u.company_name].some((v) => v?.toLowerCase().includes(q)),
  );
  return { users };
}

/** Everything support needs to help one account (Support functionality 4). */
async function accountDetail(db, id) {
  const row = await loadUserRow(id, db);
  if (!row) throw notFound('There is no account with that number.');
  const [user] = await listRows(db, [row]);
  const one = async (sql) => (await db.query(sql, [id])).rows[0];

  if (row.user_type === 'technician') {
    Object.assign(user, await one(
      `SELECT t.years_of_experience,
              coalesce((SELECT array_agg(skill ORDER BY skill) FROM technician_skills WHERE technician_id = t.user_id), '{}') AS skills,
              coalesce((SELECT array_agg(qualification ORDER BY qualification) FROM technician_qualifications WHERE technician_id = t.user_id), '{}') AS qualifications,
              (SELECT count(*)::int FROM service_requests r JOIN bids b ON b.request_id = r.service_request_id
                 AND b.status = 'accepted' AND b.technician_id = t.user_id WHERE r.status = 'completed') AS jobs_done,
              (SELECT coalesce(sum(amount), 0) FROM payments WHERE payee_technician_id = t.user_id AND status = 'released') AS earned
       FROM technicians t WHERE t.user_id = $1`,
    ));
  }
  if (row.user_type === 'company') {
    Object.assign(user, await one(
      `SELECT c.registration_number, c.tax_number, c.website, c.business_category,
              (SELECT count(*)::int FROM orders WHERE company_id = c.user_id AND status <> 'cancelled') AS orders_sold,
              (SELECT count(*)::int FROM technicians WHERE company_id = c.user_id) AS technicians,
              (SELECT coalesce(sum(amount), 0) FROM payments WHERE payee_company_id = c.user_id AND status = 'released') AS earned
       FROM companies c WHERE c.user_id = $1`,
    ));
  }
  if (row.user_type === 'customer') {
    Object.assign(user, await one('SELECT count(*)::int AS requests FROM service_requests WHERE customer_id = $1'));
  }

  const activity = await one(
    `SELECT (SELECT count(*)::int FROM orders WHERE placed_by_user_id = $1) AS orders_placed,
            (SELECT coalesce(sum(amount), 0) FROM payments WHERE payer_user_id = $1 AND status <> 'refunded') AS paid,
            (SELECT count(*)::int FROM reviews WHERE reviewer_id = $1) AS reviews_written,
            (SELECT count(*)::int FROM support_tickets WHERE author_user_id = $1) AS tickets,
            (SELECT coalesce(sum(delta), 0)::int FROM points_ledger WHERE user_id = $1) AS points,
            (SELECT count(*)::int FROM points_ledger WHERE user_id = $1) AS entries,
            (SELECT coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::int FROM points_ledger WHERE user_id = $1) AS lifetime`,
  );
  const { rows: tier } = await db.query(
    'SELECT tier_name FROM tiers WHERE min_lifetime_points <= $1 ORDER BY min_lifetime_points DESC LIMIT 1',
    [activity.lifetime],
  );
  const { rows: history } = await db.query(
    'SELECT * FROM staff_manages_user WHERE user_id = $1 ORDER BY changed_at DESC',
    [id],
  );
  const staff = await persons(db, [...new Set(history.map((h) => h.staff_id))]);
  const { entries, lifetime: _l, ...rest } = activity;
  return {
    user,
    activity: { ...rest, tier: entries ? (tier[0]?.tier_name ?? null) : null },
    history: history.map((h) => ({ ...h, staff: personOf(staff, h.staff_id) })),
  };
}

export async function getAccount(id) {
  return accountDetail(pool, Number(id) || 0);
}

export async function manageAccount(me, id, body) {
  return withTransaction(async (db) => {
    const userId = Number(id) || 0;
    const { rows } = await db.query('SELECT * FROM users WHERE user_id = $1 FOR UPDATE', [userId]);
    const u = rows[0];
    if (!u) throw notFound('There is no account with that number.');
    if (u.user_type === 'staff' && me.role !== 'admin') {
      throw forbidden('Only admins can modify staff accounts.');
    }
    const actions = [];
    if (typeof body.is_active === 'boolean' && body.is_active !== u.is_active) {
      if (userId === me.user_id && !body.is_active) throw unprocessable('You can’t disable your own account.');
      actions.push(['is_active', body.is_active, body.is_active ? 'reactivated' : 'deactivated']);
    }
    let newlyVerified = false;
    if (typeof body.is_verified === 'boolean' && body.is_verified !== u.is_verified) {
      actions.push(['is_verified', body.is_verified, body.is_verified ? 'verified' : 'unverified']);
      if (body.is_verified) newlyVerified = true;
    }
    for (const [i, [column, value, action]] of actions.entries()) {
      await db.query(`UPDATE users SET ${column} = $2, updated_at = now() WHERE user_id = $1`, [userId, value]);
      // (staff_id, user_id, changed_at) is the key, so two changes in one request get distinct times.
      await db.query(
        "INSERT INTO staff_manages_user (staff_id, user_id, action, changed_at) VALUES ($1, $2, $3, now() + $4 * interval '1 microsecond')",
        [me.user_id, userId, action, i],
      );
    }
    if (newlyVerified && u.user_type !== 'staff') {
      await db.query('SELECT sp_award_points($1, $2, NULL, NULL)', [userId, 'account_verified']);
    }
    return accountDetail(db, userId);
  });
}

// Admin functionality 2: an admin creates another admin or support account (`sp_create_admin`, D-116).
export async function createAdmin(me, body) {
  const fields = {};
  for (const [k, label] of [['first_name', 'a first name'], ['last_name', 'a last name'], ['email', 'an email'], ['phone_number', 'a phone number']]) {
    if (blank(body[k])) fields[k] = `Enter ${label}.`;
  }
  if (typeof body.password !== 'string' || body.password.length < 8) fields.password = 'Use at least 8 characters.';
  const role =
    typeof body.is_admin === 'boolean'
      ? body.is_admin
        ? 'admin'
        : 'support'
      : body.role == null || body.role === ''
        ? 'admin'
        : String(body.role).trim();
  if (!['admin', 'support'].includes(role)) fields.role = 'Pick admin or support.';
  if (Object.keys(fields).length) throw unprocessable('Check the highlighted fields.', fields);

  const email = String(body.email).trim().toLowerCase();
  const phone = String(body.phone_number).trim();
  const taken = async (col, value) =>
    (await pool.query(`SELECT 1 FROM users WHERE lower(${col}) = lower($1)`, [value])).rows.length > 0;
  if (await taken('email', email)) throw conflict('An account already uses this email.', { email: 'An account already uses this email.' });
  if (await taken('phone_number', phone)) {
    throw conflict('An account already uses this phone number.', { phone_number: 'An account already uses this phone number.' });
  }
  const hashed = await bcrypt.hash(body.password, env.BCRYPT_ROUNDS);
  const newId = await withTransaction(async (db) => {
    const { rows } = await db.query('SELECT sp_create_admin($1, $2, $3, $4, $5, $6, $7) AS user_id', [
      email, phone, hashed, clean(body.first_name), clean(body.last_name), clean(body.department_shift), me.user_id,
    ]);
    const id = rows[0].user_id;
    if (role === 'support') {
      await db.query("UPDATE staff SET role = 'support', privilege = 'standard' WHERE user_id = $1", [id]);
      await db.query(
        `UPDATE audit_logs SET after = jsonb_set(after, '{role}', '"support"')
         WHERE entity_name = 'users' AND entity_id = $1 AND action = 'create_admin'`,
        [id],
      );
    } else {
      await db.query("UPDATE staff SET privilege = 'full' WHERE user_id = $1", [id]);
    }
    return id;
  });
  const [user] = await listRows(pool, [await loadUserRow(newId)]);
  return { user };
}

export async function deleteAdmin(me, id) {
  const userId = parsePosInt(id);
  if (userId === me.user_id) throw unprocessable('You can’t delete your own account.');
  return withTransaction(async (db) => {
    const { rows } = await db.query("SELECT user_id, email FROM users WHERE user_id = $1 AND user_type = 'staff' FOR UPDATE", [userId]);
    if (!rows[0]) throw notFound('There is no staff account with that number.');
    try {
      await db.query('DELETE FROM users WHERE user_id = $1', [userId]);
    } catch (err) {
      if (err.code === '23503') {
        throw conflict('This staff account has activity history and cannot be deleted; disable it instead.');
      }
      throw err;
    }
    await db.query(
      "INSERT INTO audit_logs (actor_user_id, action, entity_name, entity_id, before) VALUES ($1, 'delete_staff', 'staff', $2, $3)",
      [me.user_id, userId, JSON.stringify({ email: rows[0].email })],
    );
  });
}

// --- money: payments and disputes (Admin 6, Support 3) --------------------

async function paymentViews(db, rows) {
  if (!rows.length) return [];
  const ids = rows.map((p) => p.payment_id);
  const discounts = await paymentDiscounts(db, ids);
  const bonuses = await paymentBonuses(db, ids);
  const people = await persons(db, [...new Set(rows.flatMap((p) => [p.payer_user_id, p.payee_technician_id ?? p.payee_company_id]).filter((v) => v != null))]);
  const { rows: reqs } = await db.query(
    `SELECT r.service_request_id, r.status, s.name AS service FROM service_requests r
     JOIN services s ON s.service_id = r.service_id WHERE r.service_request_id = ANY($1)`,
    [rows.map((p) => p.service_request_id).filter((v) => v != null)],
  );
  const { rows: orders } = await db.query('SELECT order_id, status FROM orders WHERE order_id = ANY($1)', [
    rows.map((p) => p.order_id).filter((v) => v != null),
  ]);
  const { rows: disputes } = await db.query('SELECT dispute_id, status, payment_id, request_id FROM disputes ORDER BY dispute_id');
  const reqOf = new Map(reqs.map((r) => [r.service_request_id, r]));
  const orderOf = new Map(orders.map((o) => [o.order_id, o]));
  return rows.map((p) => {
    const d = disputes.filter((x) => x.payment_id === p.payment_id || (p.service_request_id && x.request_id === p.service_request_id)).at(-1);
    return {
      ...p,
      discount: discounts.get(p.payment_id) ?? 0,
      bonus: bonuses.get(p.payment_id) ?? 0,
      payer: personOf(people, p.payer_user_id),
      payee: personOf(people, p.payee_technician_id ?? p.payee_company_id),
      request: reqOf.get(p.service_request_id) ?? null,
      order: orderOf.get(p.order_id) ?? null,
      dispute: d ? { dispute_id: d.dispute_id, status: d.status } : null,
    };
  });
}

export async function listPayments() {
  const { rows } = await pool.query('SELECT * FROM payments ORDER BY created_at DESC, payment_id DESC');
  return { payments: await paymentViews(pool, rows) };
}

// Staff verifies a pending bank/wallet transfer reference and either holds it in escrow or rejects it (D-116).
export async function decidePayment(me, id, body) {
  const action = body.action;
  if (!['approve', 'reject'].includes(action)) {
    throw unprocessable('Choose approve or reject.', { action: 'Choose approve or reject.' });
  }
  const payment = await withTransaction(async (db) => {
    const { rows } = await db.query('SELECT * FROM payments WHERE payment_id = $1 FOR UPDATE', [parsePosInt(id)]);
    const p = rows[0];
    if (!p) throw notFound('There is no payment with that number.');
    if (p.status !== 'pending') throw conflict('Only pending payments can be approved or rejected.');

    const nextStatus = action === 'approve' ? 'held' : 'refunded';
    const { rows: updated } = await db.query(
      'UPDATE payments SET status = $2 WHERE payment_id = $1 RETURNING *',
      [p.payment_id, nextStatus],
    );

    if (action === 'reject') {
      await db.query("UPDATE redemptions SET status = 'pending', payment_id = NULL WHERE payment_id = $1", [p.payment_id]);
      if (p.order_id != null) {
        const { rows: cancelled } = await db.query(
          "UPDATE orders SET status = 'cancelled' WHERE order_id = $1 AND status = 'placed' RETURNING order_id",
          [p.order_id],
        );
        if (cancelled[0]) {
          await db.query(
            `UPDATE company_parts cp SET stock_qty = cp.stock_qty + i.qty
             FROM order_items i
             WHERE i.order_id = $1 AND cp.company_id = i.company_id AND cp.part_id = i.part_id`,
            [p.order_id],
          );
        }
      }
    }

    const payload = JSON.stringify({
      payment_id: p.payment_id,
      ...(p.service_request_id ? { service_request_id: p.service_request_id } : {}),
      ...(p.order_id ? { order_id: p.order_id } : {}),
    });
    await db.query(
      'INSERT INTO notifications (user_id, kind, payload) VALUES ($1, $2, $3::jsonb)',
      [p.payer_user_id, action === 'approve' ? 'payment_approved' : 'payment_rejected', payload],
    );
    await db.query(
      'INSERT INTO audit_logs (actor_user_id, action, entity_name, entity_id, before, after) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)',
      [me.user_id, `payment_${action}`, 'payments', p.payment_id, JSON.stringify({ status: p.status }), JSON.stringify({ status: nextStatus })],
    );

    const [view] = await paymentViews(db, updated);
    return view;
  });
  return { payment };
}

async function disputeViews(db, disputes) {
  if (!disputes.length) return [];
  const { rows: pays } = await db.query('SELECT * FROM payments WHERE payment_id = ANY($1)', [
    disputes.map((d) => d.payment_id).filter((v) => v != null),
  ]);
  const payOf = new Map(pays.map((p) => [p.payment_id, p]));
  const requestIdOf = (d) => d.request_id ?? payOf.get(d.payment_id)?.service_request_id ?? null;
  const { rows: reqs } = await db.query(
    `SELECT r.service_request_id, r.status, s.name AS service FROM service_requests r
     JOIN services s ON s.service_id = r.service_id WHERE r.service_request_id = ANY($1)`,
    [disputes.map(requestIdOf).filter((v) => v != null)],
  );
  const { rows: events } = await db.query(
    'SELECT request_id, status, happened_at FROM request_events WHERE request_id = ANY($1) ORDER BY happened_at, event_id',
    [reqs.map((r) => r.service_request_id)],
  );
  const { rows: orders } = await db.query('SELECT order_id, status, order_date, company_id FROM orders WHERE order_id = ANY($1)', [
    pays.map((p) => p.order_id).filter((v) => v != null),
  ]);
  const people = await persons(db, [...new Set([
    ...disputes.map((d) => d.raised_by),
    ...pays.map((p) => p.payee_technician_id ?? p.payee_company_id),
    ...orders.map((o) => o.company_id),
  ].filter((v) => v != null))]);
  const reqOf = new Map(reqs.map((r) => [r.service_request_id, r]));
  const orderOf = new Map(orders.map((o) => [o.order_id, o]));
  return disputes.map((d) => {
    const p = payOf.get(d.payment_id) ?? null;
    const r = reqOf.get(requestIdOf(d)) ?? null;
    const o = p?.order_id ? orderOf.get(p.order_id) : null;
    return {
      ...d,
      raised_by: personOf(people, d.raised_by),
      payment: p && {
        payment_id: p.payment_id, amount: p.amount, method: p.method, status: p.status, created_at: p.created_at,
        payee: personOf(people, p.payee_technician_id ?? p.payee_company_id),
      },
      request: r && {
        ...r,
        events: events.filter((e) => e.request_id === r.service_request_id).map(({ status, happened_at }) => ({ status, happened_at })),
      },
      order: o ? { order_id: o.order_id, status: o.status, order_date: o.order_date, company: personOf(people, o.company_id) } : null,
    };
  });
}

export async function listDisputes() {
  const { rows } = await pool.query('SELECT * FROM disputes ORDER BY dispute_id');
  return { disputes: await disputeViews(pool, rows) };
}

export async function createDispute(me, body) {
  const paymentId = body.payment_id != null && body.payment_id !== '' ? parsePosInt(body.payment_id) : null;
  const requestId = body.request_id != null && body.request_id !== '' ? parsePosInt(body.request_id) : null;
  if (paymentId == null && requestId == null) {
    throw unprocessable('Choose a payment or service request to dispute.');
  }
  const reason = clean(body.reason);
  if (reason && reason.length > 500) {
    throw unprocessable('Keep your note under 500 characters.', { reason: 'Too long.' });
  }
  return withTransaction(async (db) => {
    let resolvedPaymentId = paymentId;
    let resolvedRequestId = requestId;
    if (paymentId != null) {
      const { rows } = await db.query('SELECT * FROM payments WHERE payment_id = $1', [paymentId]);
      const p = rows[0];
      if (!p || (Number(p.payer_user_id) !== Number(me.user_id) && Number(p.payee_technician_id) !== Number(me.user_id))) {
        throw notFound('No payment of yours with that number.');
      }
      if (resolvedRequestId == null && p.service_request_id != null) {
        resolvedRequestId = p.service_request_id;
      }
    }
    if (requestId != null) {
      const { rows } = await db.query('SELECT * FROM service_requests WHERE service_request_id = $1', [requestId]);
      const r = rows[0];
      const { rows: techRows } = r
        ? await db.query(
            `SELECT coalesce(
               (SELECT technician_id FROM bids WHERE request_id = $1 AND status = 'accepted'),
               (SELECT technician_id FROM technician_slots WHERE slot_id = $2)
             ) AS tech_id`,
            [r.service_request_id, r.slot_id],
          )
        : { rows: [] };
      const techId = techRows[0]?.tech_id ?? null;
      if (!r || (Number(r.customer_id) !== Number(me.user_id) && Number(techId) !== Number(me.user_id))) {
        throw notFound('No request of yours with that number.');
      }
      if (resolvedPaymentId == null) {
        const { rows: payRows } = await db.query(
          'SELECT payment_id FROM payments WHERE service_request_id = $1 ORDER BY payment_id DESC LIMIT 1',
          [r.service_request_id],
        );
        if (payRows[0]) resolvedPaymentId = payRows[0].payment_id;
      }
    }
    const { rows: dup } = await db.query(
      `SELECT 1 FROM disputes
       WHERE status IN ('open', 'investigating')
         AND (($1::bigint IS NOT NULL AND payment_id = $1) OR ($2::bigint IS NOT NULL AND request_id = $2))
       LIMIT 1`,
      [resolvedPaymentId, resolvedRequestId],
    );
    if (dup[0]) throw conflict('There is already an open dispute for this item.');

    const { rows: inserted } = await db.query(
      `INSERT INTO disputes (payment_id, request_id, raised_by, status)
       VALUES ($1, $2, $3, 'open') RETURNING *`,
      [resolvedPaymentId, resolvedRequestId, me.user_id],
    );
    const d = inserted[0];
    await db.query(
      `INSERT INTO notifications (user_id, kind, payload)
       SELECT s.user_id, 'dispute_opened', jsonb_build_object('dispute_id', $1::bigint)
       FROM staff s JOIN users u ON u.user_id = s.user_id WHERE u.is_active`,
      [d.dispute_id],
    );
    if (reason) {
      await db.query(
        "INSERT INTO audit_logs (actor_user_id, action, entity_name, entity_id, after) VALUES ($1, 'dispute_opened', 'disputes', $2, $3::jsonb)",
        [me.user_id, d.dispute_id, JSON.stringify({ reason })],
      );
    }
    return { dispute: (await disputeViews(db, [d]))[0] };
  });
}

export async function moveDispute(me, id, body) {
  return withTransaction(async (db) => {
    const { rows } = await db.query('SELECT * FROM disputes WHERE dispute_id = $1 FOR UPDATE', [Number(id) || 0]);
    const d = rows[0];
    if (!d) throw notFound('There is no dispute with that number.');
    const { status, resolution } = body;
    const paymentAction = body.payment_action ?? 'none';
    if (!['none', 'refund', 'release'].includes(paymentAction)) {
      throw unprocessable('Choose none, refund, or release for payment_action.');
    }
    if (!(DISPUTE_NEXT[d.status] ?? []).includes(status)) {
      throw unprocessable(`A dispute that is ${words(d.status)} can’t become ${words(status)}.`);
    }
    let updated;
    if (['resolved', 'rejected'].includes(status)) {
      if (blank(resolution)) throw unprocessable('Write what was decided.', { resolution: 'Write what was decided.' });
      if (paymentAction !== 'none') {
        const payId = d.payment_id;
        const reqId = d.request_id;
        const { rows: pays } = payId != null
          ? await db.query('SELECT * FROM payments WHERE payment_id = $1 FOR UPDATE', [payId])
          : reqId != null
            ? await db.query("SELECT * FROM payments WHERE service_request_id = $1 AND status IN ('pending', 'held') ORDER BY payment_id DESC LIMIT 1 FOR UPDATE", [reqId])
            : { rows: [] };
        const p = pays[0];
        if (p && paymentAction === 'refund' && ['pending', 'held'].includes(p.status)) {
          await db.query("UPDATE payments SET status = 'refunded' WHERE payment_id = $1", [p.payment_id]);
          await db.query(
            "UPDATE redemptions SET status = 'pending', payment_id = NULL WHERE payment_id = $1 AND status = 'fulfilled'",
            [p.payment_id],
          );
          if (p.order_id != null) {
            const { rows: cancelled } = await db.query(
              "UPDATE orders SET status = 'cancelled' WHERE order_id = $1 AND status IN ('placed', 'shipped') RETURNING order_id",
              [p.order_id],
            );
            if (cancelled[0]) {
              await db.query(
                `UPDATE company_parts cp SET stock_qty = cp.stock_qty + i.qty
                 FROM order_items i
                 WHERE i.order_id = $1 AND cp.company_id = i.company_id AND cp.part_id = i.part_id`,
                [p.order_id],
              );
            }
          }
        } else if (p && paymentAction === 'release' && p.status === 'held') {
          await db.query("UPDATE payments SET status = 'released' WHERE payment_id = $1", [p.payment_id]);
        }
      }
      updated = await db.query(
        'UPDATE disputes SET status = $2, resolution = $3, resolved_at = now() WHERE dispute_id = $1 RETURNING *',
        [d.dispute_id, status, clean(resolution)],
      );
    } else {
      updated = await db.query('UPDATE disputes SET status = $2 WHERE dispute_id = $1 RETURNING *', [d.dispute_id, status]);
    }
    await db.query(
      "INSERT INTO audit_logs (actor_user_id, action, entity_name, entity_id, before, after) VALUES ($1, $2, 'disputes', $3, $4::jsonb, $5::jsonb)",
      [me.user_id, `dispute_${status}`, d.dispute_id, JSON.stringify({ status: d.status }), JSON.stringify({ status, payment_action: paymentAction })],
    );
    await db.query(
      "INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'dispute_updated', $2::jsonb)",
      [d.raised_by, JSON.stringify({ dispute_id: d.dispute_id, status })],
    );
    return { dispute: (await disputeViews(db, updated.rows))[0] };
  });
}

export async function listAudit() {
  const { rows } = await pool.query('SELECT * FROM audit_logs ORDER BY created_at DESC, log_id DESC');
  const people = await persons(pool, [...new Set(rows.map((r) => r.actor_user_id).filter((v) => v != null))]);
  return { logs: rows.map((r) => ({ ...r, actor: personOf(people, r.actor_user_id) })) };
}

// --- support: requests and tickets ----------------------------------------

export async function listRequests() {
  const { rows } = await pool.query('SELECT * FROM service_requests ORDER BY created_at DESC, service_request_id DESC');
  if (!rows.length) return { requests: [] };
  const views = await requestViews(rows);
  // The dispute a request is in: one naming the request, or one over any of its payments; the newest.
  const { rows: disputes } = await pool.query(
    `SELECT d.dispute_id, d.status, d.request_id, p.service_request_id AS paid_request_id
     FROM disputes d LEFT JOIN payments p ON p.payment_id = d.payment_id
     ORDER BY d.dispute_id`,
  );
  return {
    requests: rows.map((r) => {
      const id = r.service_request_id;
      const d = disputes.filter((x) => x.request_id === id || x.paid_request_id === id).at(-1);
      return { ...views.summary(r), dispute: d ? { dispute_id: d.dispute_id, status: d.status } : null };
    }),
  };
}

async function ticketViews(db, tickets) {
  const people = await persons(db, [...new Set(tickets.flatMap((x) => [x.author_user_id, x.assigned_staff_id]).filter((v) => v != null))]);
  return tickets.map((x) => ({ ...x, author: personOf(people, x.author_user_id), assigned_to: personOf(people, x.assigned_staff_id) }));
}

export async function listTickets() {
  const { rows } = await pool.query('SELECT * FROM support_tickets ORDER BY created_at DESC, ticket_id DESC');
  return { tickets: await ticketViews(pool, rows) };
}

export async function listMyTickets(user) {
  const { rows } = await pool.query(
    'SELECT * FROM support_tickets WHERE author_user_id = $1 ORDER BY created_at DESC, ticket_id DESC',
    [user.user_id],
  );
  return { tickets: await ticketViews(pool, rows) };
}

// Customers, technicians, companies, and staff can submit a ticket for admins/support to review (D-128).
export async function createTicket(user, body) {
  const kind = body.ticket_kind == null || body.ticket_kind === '' ? 'support' : String(body.ticket_kind).trim();
  const fields = {};
  if (!['support', 'complaint'].includes(kind)) fields.ticket_kind = 'Choose question (support) or complaint.';
  if (blank(body.subject)) fields.subject = 'Enter a short subject.';
  else if (String(body.subject).trim().length > 160) fields.subject = 'Keep the subject under 160 characters.';
  if (blank(body.body)) fields.body = 'Describe the issue or question.';
  else if (String(body.body).trim().length > 2000) fields.body = 'Keep the description under 2,000 characters.';
  if (Object.keys(fields).length) throw unprocessable('Check the highlighted fields.', fields);

  return withTransaction(async (db) => {
    const isEscalated = user.user_type === 'staff';
    const { rows } = await db.query(
      `INSERT INTO support_tickets (author_user_id, ticket_kind, subject, body, status, is_escalated)
       VALUES ($1, $2, $3, $4, 'open', $5) RETURNING *`,
      [user.user_id, kind, clean(body.subject), clean(body.body), isEscalated],
    );
    const ticket = rows[0];
    await db.query(
      `INSERT INTO notifications (user_id, kind, payload)
       SELECT s.user_id, 'ticket_submitted', jsonb_build_object('ticket_id', $1::bigint, 'subject', $2::text)
       FROM staff s JOIN users u ON u.user_id = s.user_id
       WHERE u.is_active AND s.user_id <> $3 AND ($4::boolean = false OR s.role = 'admin')`,
      [ticket.ticket_id, ticket.subject, user.user_id, isEscalated],
    );
    return { ticket: (await ticketViews(db, [ticket]))[0] };
  });
}

export async function moveTicket(me, id, body) {
  return withTransaction(async (db) => {
    const { rows } = await db.query('SELECT * FROM support_tickets WHERE ticket_id = $1 FOR UPDATE', [Number(id) || 0]);
    const x = rows[0];
    if (!x) throw notFound('There is no ticket with that number.');
    const prevStatus = x.status;
    const prevEscalated = x.is_escalated;
    if (body.status !== undefined) {
      if (!(TICKET_NEXT[x.status] ?? []).includes(body.status)) {
        throw unprocessable(`A ticket that is ${words(x.status)} can’t become ${words(body.status)}.`);
      }
      x.status = body.status;
      if (['resolved', 'closed'].includes(body.status)) x.closed_at ??= new Date();
      if (body.status === 'in_progress') x.assigned_staff_id ??= me.user_id;
    }
    if (body.assign_to_me) x.assigned_staff_id = me.user_id;
    if (typeof body.is_escalated === 'boolean') {
      if (['resolved', 'closed'].includes(x.status)) throw unprocessable('This ticket is finished, so it can’t be escalated.');
      x.is_escalated = body.is_escalated;
    }
    const { rows: updated } = await db.query(
      `UPDATE support_tickets SET status = $2, closed_at = $3, assigned_staff_id = $4, is_escalated = $5
       WHERE ticket_id = $1 RETURNING *`,
      [x.ticket_id, x.status, x.closed_at, x.assigned_staff_id, x.is_escalated],
    );
    if (x.status !== prevStatus && Number(x.author_user_id) !== Number(me.user_id)) {
      await db.query(
        "INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'ticket_updated', $2::jsonb)",
        [x.author_user_id, JSON.stringify({ ticket_id: x.ticket_id, status: x.status })],
      );
    }
    if (x.is_escalated && !prevEscalated && Number(x.author_user_id) !== Number(me.user_id)) {
      await db.query(
        "INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'ticket_escalated', $2::jsonb)",
        [x.author_user_id, JSON.stringify({ ticket_id: x.ticket_id, status: x.status })],
      );
    }
    return { ticket: (await ticketViews(db, updated))[0] };
  });
}

// --- platform receiving payment accounts (D-121) ----------------------------
// Stored on the oldest active admin's `staff` row so only the oldest active
// admin can edit them while every user reads the same live DB values.

const DEFAULT_ACCOUNTS = {
  bank_label: 'TechSync Bank Account (CIB Egypt)',
  bank_account: 'EG38 0010 0123 0000 0010 0045 8921 0',
  wallet_label: 'TechSync Vodafone Cash / Wallet',
  wallet_number: '0100 912 5083',
};

async function oldestActiveAdmin(db = pool) {
  const { rows } = await db.query(
    `SELECT s.user_id, s.receiving_bank_label, s.receiving_bank_account,
            s.receiving_wallet_label, s.receiving_wallet_number
     FROM staff s
     JOIN users u ON u.user_id = s.user_id
     WHERE s.role = 'admin' AND u.is_active
     ORDER BY u.created_at ASC, u.user_id ASC
     LIMIT 1`,
  );
  return rows[0] ?? null;
}

const accountsFromRow = (row) => ({
  bank_label: row?.receiving_bank_label || DEFAULT_ACCOUNTS.bank_label,
  bank_account: row?.receiving_bank_account || DEFAULT_ACCOUNTS.bank_account,
  wallet_label: row?.receiving_wallet_label || DEFAULT_ACCOUNTS.wallet_label,
  wallet_number: row?.receiving_wallet_number || DEFAULT_ACCOUNTS.wallet_number,
});

export async function getPaymentAccounts(user) {
  const owner = await oldestActiveAdmin(pool);
  return {
    accounts: accountsFromRow(owner),
    owner_admin_id: owner ? Number(owner.user_id) : null,
    can_edit: Boolean(owner && user?.user_type === 'staff' && Number(owner.user_id) === Number(user.user_id)),
  };
}

export async function updatePaymentAccounts(user, body) {
  const owner = await oldestActiveAdmin(pool);
  if (!owner || Number(owner.user_id) !== Number(user.user_id)) {
    throw forbidden('Only the oldest active admin can edit the platform payment accounts.');
  }
  const fields = {};
  for (const [k, label] of [
    ['bank_label', 'a bank account label'],
    ['bank_account', 'a bank account or IBAN'],
    ['wallet_label', 'a wallet label'],
    ['wallet_number', 'a wallet phone number'],
  ]) {
    if (blank(body[k])) fields[k] = `Enter ${label}.`;
  }
  if (Object.keys(fields).length) throw unprocessable('Check the highlighted fields.', fields);

  const { rows } = await pool.query(
    `UPDATE staff
     SET receiving_bank_label = $2,
         receiving_bank_account = $3,
         receiving_wallet_label = $4,
         receiving_wallet_number = $5
     WHERE user_id = $1
     RETURNING user_id, receiving_bank_label, receiving_bank_account,
               receiving_wallet_label, receiving_wallet_number`,
    [
      owner.user_id,
      clean(body.bank_label),
      clean(body.bank_account),
      clean(body.wallet_label),
      clean(body.wallet_number),
    ],
  );
  return {
    accounts: accountsFromRow(rows[0]),
    owner_admin_id: Number(owner.user_id),
    can_edit: true,
  };
}
