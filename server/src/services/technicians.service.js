// Technician search and public profile (Customer functionalities 2, 4, 5;
// docs/api/CONTRACT.md "GET /technicians" and "GET /technicians/:id").
//
// Filters mirror the fake API: `skill` is a case-insensitive part-match over
// technician_skills (the §7.4 trigram index serves it), `governorate` is exact,
// `min_rating` compares against `rating_cache` (unrated counts as 0), and
// `available=true` asks for a free slot within the next 7 days. Only
// technicians who are active on both rows appear.

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { reassignCompanyTechnicianJobs } from './company.service.js';
import { FREE_SLOT, TECHNICIAN_OF, loadPersons } from './views.js';

export function parseTechnicianFilters(query) {
  const skill = typeof query.skill === 'string' ? query.skill.trim() : '';
  const name = typeof query.name === 'string' ? query.name.trim() : '';
  const company = typeof query.company === 'string' ? query.company.trim() : '';
  const governorate =
    typeof query.governorate === 'string' && query.governorate.trim()
      ? query.governorate
      : null;
  const minRating = Number(query.min_rating ?? 0);
  return {
    skill: skill || null,
    name: name || null,
    company: company || null,
    governorate,
    minRating: Number.isFinite(minRating) && minRating > 0 ? minRating : 0,
    available: query.available === 'true',
  };
}

const CARD_SELECT = `
  SELECT
    u.user_id,
    u.first_name,
    u.last_name,
    u.address_governorate,
    u.bio,
    u.is_verified,
    t.years_of_experience,
    t.is_active,
    t.rating_cache,
    coalesce(
      (SELECT array_agg(skill ORDER BY skill) FROM technician_skills
       WHERE technician_id = t.user_id),
      ARRAY[]::text[]) AS skills,
    CASE WHEN comp.user_id IS NULL THEN NULL
         ELSE jsonb_build_object('user_id', comp.user_id, 'company_name', comp.company_name)
    END AS company,
    (SELECT count(*)::int FROM service_requests r
     WHERE r.status = 'completed'
       AND coalesce(
             (SELECT technician_id FROM bids
              WHERE request_id = r.service_request_id AND status = 'accepted'),
             (SELECT ts.technician_id FROM technician_slots ts
              WHERE ts.slot_id = r.slot_id)) = t.user_id) AS finished_jobs,
    (SELECT min(ts.start_time) FROM technician_slots ts
     WHERE ts.technician_id = t.user_id
       AND NOT ts.is_blocked AND ts.start_time > now()
       AND NOT EXISTS (SELECT 1 FROM service_requests r WHERE r.slot_id = ts.slot_id)
    ) AS next_free_slot
  FROM technicians t
  JOIN users u ON u.user_id = t.user_id
  LEFT JOIN companies comp ON comp.user_id = t.company_id
  WHERE u.is_active`;

export async function searchTechnicians(filters, db = pool) {
  const conditions = ['t.is_active'];
  const values = [];

  if (filters.skill) {
    values.push(filters.skill);
    const p = `$${values.length}`;
    conditions.push(`(
      EXISTS (
        SELECT 1 FROM technician_skills sk
        WHERE sk.technician_id = t.user_id
          AND (sk.skill ILIKE '%' || ${p} || '%' OR word_similarity(${p}, sk.skill) >= 0.35)
      )
      OR EXISTS (
        SELECT 1 FROM technician_qualifications q
        WHERE q.technician_id = t.user_id
          AND (q.qualification ILIKE '%' || ${p} || '%' OR word_similarity(${p}, q.qualification) >= 0.35)
      )
    )`);
  }
  if (filters.name) {
    values.push(filters.name);
    const p = `$${values.length}`;
    conditions.push(
      `((u.first_name || ' ' || u.last_name) ILIKE '%' || ${p} || '%' OR word_similarity(${p}, u.first_name || ' ' || u.last_name) >= 0.35)`,
    );
  }
  if (filters.company) {
    values.push(filters.company);
    const p = `$${values.length}`;
    conditions.push(
      `(comp.company_name IS NOT NULL AND (comp.company_name ILIKE '%' || ${p} || '%' OR word_similarity(${p}, comp.company_name) >= 0.35))`,
    );
  }
  if (filters.governorate) {
    values.push(filters.governorate);
    conditions.push(`u.address_governorate = $${values.length}`);
  }
  if (filters.minRating > 0) {
    values.push(filters.minRating);
    conditions.push(`coalesce(t.rating_cache, 0) >= $${values.length}`);
  }
  if (filters.available) {
    conditions.push(`EXISTS (
      SELECT 1 FROM technician_slots ts
      WHERE ts.technician_id = t.user_id
        AND NOT ts.is_blocked
        AND ts.start_time > now()
        AND ts.start_time <= now() + interval '7 days'
        AND NOT EXISTS (SELECT 1 FROM service_requests r WHERE r.slot_id = ts.slot_id))`);
  }

  const where = conditions.length ? ` AND ${conditions.join(' AND ')}` : '';
  const { rows } = await db.query(
    `${CARD_SELECT}${where}
     ORDER BY t.rating_cache DESC NULLS LAST, finished_jobs DESC, u.user_id`,
    values,
  );

  return { technicians: rows };
}

export async function getTechnicianProfile(id, db = pool) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) throw notFound('No technician with that id.');

  const { rows } = await db.query(`${CARD_SELECT} AND t.user_id = $1`, [numId]);
  if (!rows[0]) throw notFound('No technician with that id.');

  const [qualifications, reviews, slots] = await Promise.all([
    db.query(
      `SELECT coalesce(
         (SELECT array_agg(qualification ORDER BY qualification) FROM technician_qualifications
          WHERE technician_id = $1),
         ARRAY[]::text[]) AS qualifications`,
      [numId],
    ),
    db.query(
      `SELECT v.review_id, v.rating, v.comment, v.review_date, v.service_request_id,
              jsonb_build_object(
                'user_id', u.user_id, 'user_type', u.user_type,
                'first_name', u.first_name, 'last_name', u.last_name) AS reviewer
       FROM reviews v
       JOIN users u ON u.user_id = v.reviewer_id
       WHERE v.technician_id = $1
       ORDER BY v.review_date DESC, v.review_id DESC`,
      [numId],
    ),
    db.query(
      `SELECT slot_id, start_time, end_time FROM technician_slots
       WHERE technician_id = $1 AND ${FREE_SLOT} ORDER BY start_time`,
      [numId],
    ),
  ]);

  return {
    technician: { ...rows[0], qualifications: qualifications.rows[0].qualifications },
    reviews: reviews.rows,
    slots: rows[0].is_active ? slots.rows : [],
  };
}

// ---------------------------------------------------------------------------
// The technician's own availability and profile (Technician 2, 3; `/me`).

async function slotView(db, slot) {
  const { rows } = await db.query(
    `SELECT r.service_request_id, r.status, s.name AS service_name, r.customer_id
     FROM service_requests r JOIN services s ON s.service_id = r.service_id
     WHERE r.slot_id = $1`,
    [slot.slot_id],
  );
  if (!rows[0]) return { ...slot, request: null };

  const persons = await loadPersons(db, [rows[0].customer_id]);
  const customer = persons.get(rows[0].customer_id);
  return {
    ...slot,
    request: {
      service_request_id: rows[0].service_request_id,
      status: rows[0].status,
      service: rows[0].service_name,
      customer: customer
        ? {
            user_id: customer.user_id,
            user_type: customer.user_type,
            first_name: customer.first_name,
            last_name: customer.last_name,
          }
        : null,
    },
  };
}

export async function listMySlots(user) {
  const { rows } = await pool.query(
    `SELECT * FROM technician_slots
     WHERE technician_id = $1 AND end_time > date_trunc('day', now())
     ORDER BY start_time`,
    [user.user_id],
  );
  return { slots: await Promise.all(rows.map((s) => slotView(pool, s))) };
}

export async function createSlot(user, body) {
  const start = new Date(body.start_time);
  const end = new Date(body.end_time);
  const fields = {};
  if (Number.isNaN(start.getTime())) fields.start_time = 'Choose when it starts.';
  else if (start <= new Date()) fields.start_time = 'Choose a time that is still ahead.';
  if (Number.isNaN(end.getTime())) fields.end_time = 'Choose when it ends.';
  else if (!fields.start_time && end <= start) fields.end_time = 'It has to end after it starts.';
  if (Object.keys(fields).length) throw unprocessable('Some details need fixing.', fields);

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT sp_set_availability($1, $2, $3, $4) AS slot_id',
      [user.user_id, start.toISOString(), end.toISOString(), body.is_blocked ?? false],
    );
    const { rows: slots } = await client.query(
      'SELECT * FROM technician_slots WHERE slot_id = $1',
      [rows[0].slot_id],
    );
    return { slot: await slotView(client, slots[0]) };
  });
}

export async function deleteSlot(user, id) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) throw notFound("That time isn't yours.");

  await withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM technician_slots WHERE slot_id = $1 AND technician_id = $2 FOR UPDATE',
      [numId, user.user_id],
    );
    if (!rows[0]) throw notFound("That time isn't yours.");

    const held = await client.query(
      'SELECT 1 FROM service_requests WHERE slot_id = $1',
      [numId],
    );
    if (held.rows[0]) {
      throw conflict(
        'A customer booked this time, so it stays. Decline the booking to free it.',
      );
    }

    await client.query('DELETE FROM technician_slots WHERE slot_id = $1', [numId]);
  });
}

async function myProfile(user, db = pool) {
  const { rows } = await db.query(
    `SELECT u.bio, u.is_verified, t.years_of_experience, t.is_active, t.rating_cache,
            t.company_id, c.company_name, t.pending_company_id, pc.company_name AS pending_company_name,
            coalesce((SELECT array_agg(skill ORDER BY skill) FROM technician_skills
                      WHERE technician_id = t.user_id), ARRAY[]::text[]) AS skills,
            coalesce((SELECT array_agg(qualification ORDER BY qualification)
                      FROM technician_qualifications
                      WHERE technician_id = t.user_id), ARRAY[]::text[]) AS qualifications
     FROM technicians t
     JOIN users u ON u.user_id = t.user_id
     LEFT JOIN companies c ON c.user_id = t.company_id
     LEFT JOIN companies pc ON pc.user_id = t.pending_company_id
     WHERE t.user_id = $1`,
    [user.user_id],
  );
  return { user_id: user.user_id, ...rows[0] };
}

export async function getMyTechnicianProfile(user) {
  return { technician: await myProfile(user) };
}

export async function updateMyTechnicianProfile(user, patch) {
  return withTransaction(async (client) => {
    if ('years_of_experience' in patch && patch.years_of_experience != null) {
      await client.query(
        'UPDATE technicians SET years_of_experience = $2 WHERE user_id = $1',
        [user.user_id, patch.years_of_experience],
      );
    }
    if ('is_active' in patch && patch.is_active != null) {
      await client.query('UPDATE technicians SET is_active = $2 WHERE user_id = $1', [
        user.user_id,
        patch.is_active,
      ]);
    }
    if ('bio' in patch) {
      await client.query('UPDATE users SET bio = $2, updated_at = now() WHERE user_id = $1', [
        user.user_id,
        patch.bio === '' ? null : patch.bio,
      ]);
    }
    if ('skills' in patch && patch.skills != null) {
      await client.query('DELETE FROM technician_skills WHERE technician_id = $1', [
        user.user_id,
      ]);
      if (patch.skills.length) {
        await client.query(
          `INSERT INTO technician_skills (technician_id, skill)
           SELECT $1, value FROM unnest($2::text[]) AS value`,
          [user.user_id, patch.skills],
        );
      }
    }
    if ('qualifications' in patch && patch.qualifications != null) {
      await client.query('DELETE FROM technician_qualifications WHERE technician_id = $1', [
        user.user_id,
      ]);
      if (patch.qualifications.length) {
        await client.query(
          `INSERT INTO technician_qualifications (technician_id, qualification)
           SELECT $1, value FROM unnest($2::text[]) AS value`,
          [user.user_id, patch.qualifications],
        );
      }
    }
    return { technician: await myProfile(user, client) };
  });
}

// Technician company affiliation (D-118): request to join a company (company must
// approve via POST /companies/me/technicians) or leave/cancel freely at any time.
export async function requestJoinCompany(user, body) {
  const companyId = Number(body.company_id);
  if (!Number.isInteger(companyId) || companyId <= 0) {
    throw unprocessable('Choose a company to request joining.', { company_id: 'Choose a company.' });
  }
  return withTransaction(async (client) => {
    const { rows: techRows } = await client.query(
      'SELECT company_id FROM technicians WHERE user_id = $1 FOR UPDATE',
      [user.user_id],
    );
    if (!techRows[0]) throw notFound('Technician account not found.');
    if (techRows[0].company_id != null) {
      throw conflict('Leave your current company before requesting to join another.');
    }
    const { rows: compRows } = await client.query(
      `SELECT c.user_id FROM companies c JOIN users u ON u.user_id = c.user_id
       WHERE c.user_id = $1 AND u.is_active AND c.company_type IN ('technician_only', 'both')`,
      [companyId],
    );
    if (!compRows[0]) {
      throw unprocessable('That company does not employ technicians.', {
        company_id: 'Choose an active company that employs technicians.',
      });
    }
    await client.query(
      'UPDATE technicians SET pending_company_id = $2 WHERE user_id = $1',
      [user.user_id, companyId],
    );
    const { rows: uRows } = await client.query(
      'SELECT first_name, last_name FROM users WHERE user_id = $1',
      [user.user_id],
    );
    const techName = uRows[0] ? `${uRows[0].first_name} ${uRows[0].last_name}`.trim() : 'A technician';
    await client.query(
      `INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'technician_join_requested', $2::jsonb)`,
      [companyId, JSON.stringify({ technician_id: user.user_id, technician_name: techName })],
    );
    return { technician: await myProfile(user, client) };
  });
}

export async function leaveCompany(user) {
  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT company_id, pending_company_id FROM technicians WHERE user_id = $1 FOR UPDATE',
      [user.user_id],
    );
    if (!rows[0]) throw notFound('Technician account not found.');
    const prevCompanyId = rows[0].company_id;
    if (prevCompanyId == null && rows[0].pending_company_id == null) {
      throw conflict('You are already working as a freelancer with no pending request.');
    }
    await client.query(
      'UPDATE technicians SET company_id = NULL, pending_company_id = NULL WHERE user_id = $1',
      [user.user_id],
    );
    if (prevCompanyId != null) {
      await reassignCompanyTechnicianJobs(client, prevCompanyId, user.user_id);
      const { rows: uRows } = await client.query(
        'SELECT first_name, last_name FROM users WHERE user_id = $1',
        [user.user_id],
      );
      const techName = uRows[0] ? `${uRows[0].first_name} ${uRows[0].last_name}`.trim() : 'A technician';
      await client.query(
        `INSERT INTO notifications (user_id, kind, payload) VALUES ($1, 'technician_left_company', $2::jsonb)`,
        [prevCompanyId, JSON.stringify({ technician_id: user.user_id, technician_name: techName })],
      );
    }
    return { technician: await myProfile(user, client) };
  });
}

/**
 * Technician functionality 12: counts, escrow figures and the last six months
 * by completion month (the mock's computation, in SQL).
 */
export async function getMyStats(user) {
  const id = user.user_id;
  const monthKey = `to_char(happened_at AT TIME ZONE 'UTC', 'YYYY-MM')`;

  const [counts, bids, months] = await Promise.all([
    pool.query(
      `SELECT
         count(*) FILTER (WHERE status = 'completed')::int AS completed_jobs,
         count(*) FILTER (WHERE status IN ('assigned', 'in_progress'))::int AS active_jobs,
         count(*) FILTER (WHERE status = 'open' AND request_type = 'direct')::int AS bookings_waiting
       FROM service_requests WHERE ${TECHNICIAN_OF} = $1`,
      [id],
    ),
    pool.query(
      `SELECT
         count(*)::int AS bids_sent,
         count(*) FILTER (WHERE b.status = 'accepted')::int AS bids_won,
         count(*) FILTER (WHERE b.status = 'pending')::int AS bids_pending
       FROM bids b
       JOIN service_requests r ON r.service_request_id = b.request_id
       WHERE b.technician_id = $1 AND r.request_type = 'posted'`,
      [id],
    ),
    pool.query(
      `SELECT ${monthKey} AS month,
              count(DISTINCT e.request_id)::int AS jobs,
              coalesce(sum(p.amount) FILTER (WHERE p.status = 'released'), 0) AS earned
       FROM request_events e
       JOIN service_requests ON service_requests.service_request_id = e.request_id
       LEFT JOIN payments p ON p.service_request_id = service_requests.service_request_id
       WHERE e.status = 'completed' AND ${TECHNICIAN_OF} = $1
       GROUP BY 1`,
      [id],
    ),
  ]);

  const paid = await pool.query(
    `SELECT
       coalesce(sum(amount) FILTER (WHERE status = 'released'), 0) AS earned,
       coalesce(sum(amount) FILTER (WHERE status = 'held'), 0) AS in_escrow
     FROM payments WHERE payee_technician_id = $1`,
    [id],
  );
  const tech = await pool.query(
    'SELECT rating_cache FROM technicians WHERE user_id = $1',
    [id],
  );

  const byMonth = new Map(months.rows.map((m) => [m.month, m]));
  const now = new Date();
  const monthList = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1));
    return d.toISOString().slice(0, 7);
  });

  return {
    completed_jobs: counts.rows[0].completed_jobs,
    active_jobs: counts.rows[0].active_jobs,
    bookings_waiting: counts.rows[0].bookings_waiting,
    earned: Number(paid.rows[0].earned),
    in_escrow: Number(paid.rows[0].in_escrow),
    bids_sent: bids.rows[0].bids_sent,
    bids_won: bids.rows[0].bids_won,
    bids_pending: bids.rows[0].bids_pending,
    rating_cache: tech.rows[0]?.rating_cache ?? null,
    months: monthList.map((month) => ({
      month,
      jobs: byMonth.get(month)?.jobs ?? 0,
      earned: Number(byMonth.get(month)?.earned ?? 0),
    })),
  };
}
