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
  const subject = subjects[0];
  if (!['technician_id', 'company_id', 'part_id'].includes(subject)) {
    throw unprocessable(
      'Only a review of a technician, company, or part can be written.',
    );
  }

  return withTransaction(async (client) => {
    if (subject === 'technician_id') {
      if (body.service_request_id == null) {
        throw unprocessable('A technician review needs the service request id.');
      }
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
      await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [
        body.technician_id,
        'review_received',
      ]);

      return { review: inserted[0] };
    }

    if (subject === 'company_id') {
      if (body.order_id != null) {
        const { rows } = await client.query(
          'SELECT * FROM orders WHERE order_id = $1 AND placed_by_user_id = $2 AND company_id = $3',
          [body.order_id, user.user_id, body.company_id],
        );
        const order = rows[0];
        if (!order) throw notFound('No order of yours with that company.');
        if (order.status !== 'delivered') {
          throw unprocessable('You can review the company once your order is delivered.');
        }
        const dup = await client.query(
          'SELECT 1 FROM reviews WHERE order_id = $1 AND company_id = $2 AND reviewer_id = $3',
          [body.order_id, body.company_id, user.user_id],
        );
        if (dup.rows[0]) throw conflict('You already reviewed this company for this order.');
        const { rows: inserted } = await client.query(
          `INSERT INTO reviews (reviewer_id, rating, comment, company_id, order_id)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [user.user_id, body.rating, body.comment ?? null, body.company_id, body.order_id],
        );
        await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [
          user.user_id,
          'review_written',
        ]);
        return { review: inserted[0] };
      }
      if (body.service_request_id != null) {
        const { rows } = await client.query(
          'SELECT * FROM service_requests WHERE service_request_id = $1 AND customer_id = $2',
          [body.service_request_id, user.user_id],
        );
        const reqRow = rows[0];
        if (!reqRow) throw notFound('No job of yours with that company.');
        const techId = await technicianIdFor(client, reqRow);
        const { rows: techRows } = await client.query(
          'SELECT company_id FROM technicians WHERE user_id = $1',
          [techId],
        );
        if (Number(techRows[0]?.company_id) !== Number(body.company_id)) {
          throw notFound('No job of yours with that company.');
        }
        if (reqRow.status !== 'completed') {
          throw unprocessable('You can review the company once the job is completed.');
        }
        const dup = await client.query(
          'SELECT 1 FROM reviews WHERE service_request_id = $1 AND company_id = $2 AND reviewer_id = $3',
          [body.service_request_id, body.company_id, user.user_id],
        );
        if (dup.rows[0]) throw conflict('You already reviewed this company for this job.');
        const { rows: inserted } = await client.query(
          `INSERT INTO reviews (reviewer_id, rating, comment, company_id, service_request_id)
           VALUES ($1, $2, $3, $4, $5) RETURNING *`,
          [user.user_id, body.rating, body.comment ?? null, body.company_id, body.service_request_id],
        );
        await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [
          user.user_id,
          'review_written',
        ]);
        return { review: inserted[0] };
      }
      throw unprocessable('Include the order or service request id for a company review.');
    }

    // part_id
    if (body.order_id == null) {
      throw unprocessable('A part review needs the order id.');
    }
    const { rows: orders } = await client.query(
      `SELECT o.* FROM orders o
       JOIN order_items i ON i.order_id = o.order_id AND i.part_id = $3
       WHERE o.order_id = $1 AND o.placed_by_user_id = $2`,
      [body.order_id, user.user_id, body.part_id],
    );
    const order = orders[0];
    if (!order) throw notFound('That part was not in your order.');
    if (order.status !== 'delivered') {
      throw unprocessable('You can review a part once your order is delivered.');
    }
    const dup = await client.query(
      'SELECT 1 FROM reviews WHERE order_id = $1 AND part_id = $2 AND reviewer_id = $3',
      [body.order_id, body.part_id, user.user_id],
    );
    if (dup.rows[0]) throw conflict('You already reviewed this part for this order.');
    const { rows: inserted } = await client.query(
      `INSERT INTO reviews (reviewer_id, rating, comment, part_id, order_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [user.user_id, body.rating, body.comment ?? null, body.part_id, body.order_id],
    );
    await client.query('SELECT sp_award_points($1, $2, NULL, NULL)', [
      user.user_id,
      'review_written',
    ]);
    return { review: inserted[0] };
  });
}
