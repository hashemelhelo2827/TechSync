import { delay, http, HttpResponse } from 'msw'
import { db, save } from '../db.js'
import { currentUserId, fail } from './http.js'

// Fake notification endpoints (PLAN.md §4 "Common", report §2 "all users", DECISIONS D-106). Table: report §3.12
// row 40, `notifications`. Shapes: docs/api/CONTRACT.md "Notifications". Rows are written by the handlers where
// the event happens (mocks/notifications.js); these only read them and mark them read.

const LIMIT = 50
const NO_NOTIFICATION = 'No notification with that number.'

function me(request) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  const t = db()
  t.notifications ??= []
  return { t, id }
}

const mine = (t, id) => t.notifications.filter((n) => n.user_id === id)
const unreadOf = (t, id) => mine(t, id).filter((n) => !n.is_read).length
const newestFirst = (a, b) => b.created_at.localeCompare(a.created_at) || b.notification_id - a.notification_id
const view = ({ user_id: _owner, ...n }) => n

export const notificationHandlers = [
  http.get('*/me/notifications', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request)
    if (error) return error
    return HttpResponse.json({ notifications: mine(t, id).sort(newestFirst).slice(0, LIMIT).map(view), unread: unreadOf(t, id) })
  }),

  http.post('*/me/notifications/read-all', async ({ request }) => {
    await delay()
    const { error, t, id } = me(request)
    if (error) return error
    for (const n of mine(t, id)) n.is_read = true
    save()
    return HttpResponse.json({ unread: 0 })
  }),

  http.patch('*/me/notifications/:id', async ({ request, params }) => {
    await delay()
    const { error, t, id } = me(request)
    if (error) return error
    const body = await request.json().catch(() => ({}))
    if (typeof body?.is_read !== 'boolean') return fail(422, 'Some details need fixing.', { is_read: 'Send true or false.' })
    const n = mine(t, id).find((x) => x.notification_id === Number(params.id))
    if (!n) return fail(404, NO_NOTIFICATION)
    n.is_read = body.is_read
    save()
    return HttpResponse.json({ notification: view(n), unread: unreadOf(t, id) })
  }),
]
