import { nextId } from './db.js'

// The fake API's notifications (report §3.12 row 40; D-106). Rows are written where the server writes them:
// a bid (POST /requests/:id/bids), sp_accept_bid, sp_respond_booking, sp_complete_job, sp_place_order and
// sp_award_points (badges, challenges, tier changes). Kinds and payloads: docs/api/CONTRACT.md "Notifications".
export function notify(t, userId, kind, payload, when = new Date().toISOString()) {
  t.notifications ??= []
  t.notifications.push({ notification_id: nextId(t.notifications, 'notification_id'), user_id: userId, kind, payload, is_read: false, created_at: when })
}
