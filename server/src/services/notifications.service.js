// Notifications: what the procedures and the bid endpoint tell an account
// (report §2 "view notifications generated for them by bids, awards, releases,
// and tier changes"; §3.12 row 40; docs/api/CONTRACT.md "Notifications"; D-106).
//
// Rows are written where the event happens: sp_accept_bid, sp_respond_booking,
// sp_complete_job and sp_place_order (017), sp_award_points (021) and
// `POST /requests/:id/bids`. This file only reads them and marks them read.
// Every account type has notifications, staff included (none are written for
// staff yet, so theirs is empty).

import { pool } from '../db/pool.js';
import { notFound } from '../utils/errors.js';

/** How many a list returns, newest first: the header panel shows recent ones. */
export const LIMIT = 50;

const NO_NOTIFICATION = 'No notification with that number.';

const view = (n) => ({
  notification_id: Number(n.notification_id),
  kind: n.kind,
  payload: n.payload,
  is_read: n.is_read,
  created_at: n.created_at,
});

async function unreadOf(db, userId) {
  const { rows } = await db.query(
    'SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT is_read',
    [userId],
  );
  return rows[0].n;
}

export async function list(user) {
  const { rows } = await pool.query(
    `SELECT * FROM notifications WHERE user_id = $1
     ORDER BY created_at DESC, notification_id DESC LIMIT ${LIMIT}`,
    [user.user_id],
  );
  return { notifications: rows.map(view), unread: await unreadOf(pool, user.user_id) };
}

export async function mark(user, id, isRead) {
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) throw notFound(NO_NOTIFICATION);
  const { rows } = await pool.query(
    'UPDATE notifications SET is_read = $3 WHERE notification_id = $1 AND user_id = $2 RETURNING *',
    [numId, user.user_id, isRead],
  );
  if (!rows[0]) throw notFound(NO_NOTIFICATION);
  return { notification: view(rows[0]), unread: await unreadOf(pool, user.user_id) };
}

export async function readAll(user) {
  await pool.query('UPDATE notifications SET is_read = true WHERE user_id = $1 AND NOT is_read', [user.user_id]);
  return { unread: 0 };
}
