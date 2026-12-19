import { http, HttpResponse } from 'msw'
import { db, nextId, save } from '../db.js'
import { blank, currentUserId, fail } from './http.js'
import { person } from './staff.js'

// Fake chat endpoints (PLAN.md §4 "Common", report §2.1 "all users", DECISIONS D-072; PATCH /chats/:id D-075). Tables: report §3.12 rows 26–27,
// `chat_sessions` and `messages`; statuses and sender roles: §3.12.2. Shapes: docs/api/CONTRACT.md "Chats".
//
// A message's author is not stored: `sender_role` 'i' is the session's initiator, 'r' its receiver (report §4 "sent in").
// The server numbers messages per session (trigger T6) and checks the sender is a participant (T5).

function me(request) {
  const id = currentUserId(request)
  if (!id) return { error: fail(401, 'Your session has ended. Sign in again.') }
  return { t: db(), id }
}

const roleOf = (s, id) => (s.initiator_id === id ? 'i' : s.receiver_id === id ? 'r' : null)
const otherOf = (s, id) => (s.initiator_id === id ? s.receiver_id : s.initiator_id)
const messagesOf = (t, sessionId) => t.messages.filter((m) => m.session_id === sessionId).sort((a, b) => a.message_id - b.message_id)

// A session as the caller sees it.
export function chatView(t, s, id) {
  const role = roleOf(s, id)
  const msgs = messagesOf(t, s.session_id)
  const last = msgs.at(-1)
  return {
    session_id: s.session_id,
    status: s.status,
    created_at: s.created_at,
    updated_at: s.updated_at,
    initiator: person(t, s.initiator_id),
    receiver: person(t, s.receiver_id),
    my_role: role,
    other: person(t, otherOf(s, id)),
    last_message: last ? { ...last, mine: last.sender_role === role } : null,
    unread: msgs.filter((m) => m.sender_role !== role && !m.is_read).length,
  }
}

const messageView = (m, role) => ({ ...m, mine: m.sender_role === role })

// Adds a message as the caller (T6 numbers it; T5 holds because the role comes from the session) and marks the session active.
function addMessage(t, s, id, content, at = new Date().toISOString()) {
  const message = {
    session_id: s.session_id,
    message_id: nextId(messagesOf(t, s.session_id), 'message_id'),
    sender_role: roleOf(s, id),
    content,
    is_read: false,
    created_at: at,
    updated_at: at,
  }
  t.messages.push(message)
  s.updated_at = at
  return message
}

// The session the caller may read, or the error to answer with. Someone else's chat is "not found", so ids don't leak.
function ownSession(t, id, params) {
  const s = t.chat_sessions.find((x) => x.session_id === Number(params.id))
  if (!s || !roleOf(s, id)) return { error: fail(404, 'That conversation does not exist.') }
  return { s }
}

// Who "Contact support" reaches: distribute across active staff by fewest open
// conversations, preferring admins on ties (D-116).
function supportDesk(t) {
  const openCount = (uid) =>
    t.chat_sessions.filter((s) => s.status === 'open' && (s.initiator_id === uid || s.receiver_id === uid)).length
  const staff = t.staff
    .filter((s) => t.users.some((u) => u.user_id === s.user_id && u.is_active))
    .sort((a, b) => openCount(a.user_id) - openCount(b.user_id) || (b.role === 'admin') - (a.role === 'admin') || a.user_id - b.user_id)
  return staff[0]?.user_id ?? null
}

export const chatHandlers = [
  http.get('*/chats', ({ request }) => {
    const { t, id, error } = me(request)
    if (error) return error
    const chats = t.chat_sessions.filter((s) => roleOf(s, id))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map((s) => chatView(t, s, id))
    return HttpResponse.json({ chats })
  }),

  // Start a conversation with its first message (no empty sessions). An open session between the same two people,
  // whoever started it, is reused rather than duplicated.
  http.post('*/chats', async ({ request }) => {
    const { t, id, error } = me(request)
    if (error) return error
    const body = await request.json().catch(() => ({}))
    if (blank(body.content)) return fail(422, 'Write a message first.', { content: 'Write a message first.' })
    const to = body.to_support ? supportDesk(t) : Number(body.receiver_id)
    if (to === id) return fail(422, "You can't start a conversation with yourself.", { receiver_id: "You can't start a conversation with yourself." })
    const receiver = t.users.find((u) => u.user_id === to)
    if (!receiver) return fail(422, 'That person is not on TechSync.', { receiver_id: 'That person is not on TechSync.' })
    if (!receiver.is_active) return fail(422, 'That account is disabled, so it can’t receive messages.', { receiver_id: 'That account is disabled.' })

    let s = t.chat_sessions.find((x) => x.status === 'open' && roleOf(x, id) && otherOf(x, id) === to)
    const created = !s
    if (created) {
      const at = new Date().toISOString()
      s = { session_id: nextId(t.chat_sessions, 'session_id'), initiator_id: id, receiver_id: to, status: 'open', created_at: at, updated_at: at }
      t.chat_sessions.push(s)
    }
    addMessage(t, s, id, String(body.content).trim())
    save()
    return HttpResponse.json({ chat: chatView(t, s, id) }, { status: created ? 201 : 200 })
  }),

  // Reading a conversation marks the other side's messages read (`messages.is_read`).
  http.get('*/chats/:id/messages', ({ request, params }) => {
    const { t, id, error } = me(request)
    if (error) return error
    const { s, error: missing } = ownSession(t, id, params)
    if (missing) return missing
    const role = roleOf(s, id)
    let changed = false
    for (const m of messagesOf(t, s.session_id)) {
      if (m.sender_role !== role && !m.is_read) { m.is_read = true; changed = true }
    }
    if (changed) save()
    return HttpResponse.json({ chat: chatView(t, s, id), messages: messagesOf(t, s.session_id).map((m) => messageView(m, role)) })
  }),

  // Either participant closes or archives a conversation (Q-012, D-075): open → closed or archived, closed → archived.
  // Nothing reopens one; writing to the person again starts a new session.
  http.patch('*/chats/:id', async ({ request, params }) => {
    const { t, id, error } = me(request)
    if (error) return error
    const { s, error: missing } = ownSession(t, id, params)
    if (missing) return missing
    const { status } = await request.json().catch(() => ({}))
    const MOVES = { open: ['closed', 'archived'], closed: ['archived'], archived: [] }
    if (!['open', 'closed', 'archived'].includes(status)) return fail(422, 'Pick closed or archived.', { status: 'Pick closed or archived.' })
    if (!MOVES[s.status].includes(status)) return fail(422, `This conversation is ${s.status}, so it can’t be ${status === 'open' ? 'reopened' : `made ${status}`}.`)
    s.status = status
    s.updated_at = new Date().toISOString()
    save()
    return HttpResponse.json({ chat: chatView(t, s, id) })
  }),

  http.post('*/chats/:id/messages', async ({ request, params }) => {
    const { t, id, error } = me(request)
    if (error) return error
    const { s, error: missing } = ownSession(t, id, params)
    if (missing) return missing
    if (s.status !== 'open') return fail(422, `This conversation is ${s.status}, so no new messages can be sent.`)
    const body = await request.json().catch(() => ({}))
    if (blank(body.content)) return fail(422, 'Write a message first.', { content: 'Write a message first.' })
    const message = addMessage(t, s, id, String(body.content).trim())
    save()
    return HttpResponse.json({ message: messageView(message, roleOf(s, id)), chat: chatView(t, s, id) }, { status: 201 })
  }),
]
