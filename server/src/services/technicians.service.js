// Technician search and public profile (Customer functionalities 2, 4, 5;
// docs/api/CONTRACT.md "GET /technicians" and "GET /technicians/:id").
//
// Filters mirror the fake API: `skill` is a case-insensitive part-match over
// technician_skills (the §7.4 trigram index serves it), `governorate` is exact,
// `min_rating` compares against `rating_cache` (unrated counts as 0), and
// `available=true` asks for a free slot within the next 7 days. Only
// technicians who are active on both rows appear.

import { pool } from '../db/pool.js';
import { notFound } from '../utils/errors.js';
import { FREE_SLOT } from './views.js';

export function parseTechnicianFilters(query) {
  const skill = typeof query.skill === 'string' ? query.skill.trim() : '';
  const governorate =
    typeof query.governorate === 'string' && query.governorate.trim()
      ? query.governorate
      : null;
  const minRating = Number(query.min_rating ?? 0);
  return {
    skill: skill || null,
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
  WHERE u.is_active AND t.is_active`;

export async function searchTechnicians(filters, db = pool) {
  const conditions = [];
  const values = [];

  if (filters.skill) {
    values.push(`%${filters.skill}%`);
    conditions.push(`EXISTS (
      SELECT 1 FROM technician_skills sk
      WHERE sk.technician_id = t.user_id AND sk.skill ILIKE $${values.length})`);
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
    slots: slots.rows,
  };
}
