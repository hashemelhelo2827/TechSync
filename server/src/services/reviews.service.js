// Customer functionality 8: review the technician after a completed job
// (docs/api/CONTRACT.md "POST /reviews"; report §3.6, §5 item 16).
//
// Only that one review is drafted so far — the other four subjects answer 422
// until their pages are built (mock parity). The XOR shape is the reviews
// CHECK (C21) plus T4's self-review refusal; the one-review-per-job rule and
// the rating_cache refresh are enforced here and by `sp_award_points`.

import { withTransaction } from '../db/tx.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { technicianIdFor } from './views.js';

const SUBJECTS = ['customer_id', 'technician_id', 'company_id', 'part_id', 'service_id'];

export async function createReview(user, body) {
  const subjects = SUBJECTS.filter((key) => body[key] != null);
  if (subjects.length !== 1) {
    throw unprocessable('A review is about exactly one thing.');
  }
  if (subjects[0] !== 'technician_id' || body.service_request_id == null) {
    throw unprocessable(
      'Only a review of the technician after a job can be written so far.',
    );
  }

  return withTransaction(async (client) => {
    const { rows } = await client.query(
      'SELECT * FROM service_requests WHERE service_request_id = $1',
      [body.service_request_id],
    );
    const row = rows[0];
    if (!row || row.customer_id !== user.user_id) {
      throw notFound('No job of yours with that technician.');
    }
    if ((await technicianIdFor(client, row)) !== body.technician_id) {
      throw notFound('No job of yours with that technician.');
    }
    if (row.status !== 'completed') {
      throw unprocessable('You can review the technician once the job is completed.');
    }

    const existing = await client.query(
      'SELECT 1 FROM reviews WHERE service_request_id = $1 AND reviewer_id = $2',
      [body.service_request_id, user.user_id],
    );
    if (existing.rows[0]) throw conflict('You already reviewed this job.');

    const { rows: inserted } = await client.query(
      `INSERT INTO reviews
         (reviewer_id, rating, comment, technician_id, service_request_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [user.user_id, body.rating, body.comment ?? null, body.technician_id, body.service_request_id],
    );

    await client.query(
      `UPDATE technicians t
       SET rating_cache = (
         SELECT round(avg(rating)::numeric, 2) FROM reviews WHERE technician_id = t.user_id)
       WHERE t.user_id = $1`,
      [body.technician_id],
    );

    await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [
      user.user_id,
      'review_written',
    ]);

    return { review: inserted[0] };
  });
}
