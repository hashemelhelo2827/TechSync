// Messages between any two accounts (PLAN.md §4 "Common", report §2.1;
// docs/api/CONTRACT.md "Chats"; D-072, Q-012 -> D-075). Tables
// `chat_sessions` and `messages` (report §3.12 rows 26-27). A message's
// author is not stored: `sender_role` 'i' is the initiator, 'r' the
// receiver; T6 numbers each message in its session, T5 checks the session.
// Rules and messages mirror `client/src/mocks/handlers/chats.js`.

import { pool } from '../db/pool.js';
import { withTransaction } from '../db/tx.js';
import { notFound, unprocessable } from '../utils/errors.js';

const STATUSES = ['open', 'closed', 'archived'];
const MOVES = { open: ['closed', 'archived'], closed: ['archived'], archived: [] };
const blank = (v) => v === undefined || v === null || String(v).trim() === '';

const roleOf = (s, id) => (s.initiator_id === id ? 'i' : s.receiver_id === id ? 'r' : null);

/** The Staff section's person: a company also carries its name. */
export async function persons(db, ids) {
  const { rows } = await db.query(
    `SELECT u.user_id, u.user_type, u.first_name, u.last_name, c.company_name
     FROM users u LEFT JOIN companies c ON c.user_id = u.user_id
     WHERE u.user_id = ANY($1)`,
    [ids],
  );
  return new Map(rows.map((p) => [p.user_id, p]));
}

const messageView = (m, role) => ({
  session_id: m.session_id,
  message_id: m.message_id,
  sender_role: m.sender_role,
  content: m.content,
  is_read: m.is_read,
  created_at: m.created_at,
  updated_at: m.updated_at,
  mine: m.sender_role === role,
});

/** Chats as `userId` sees them. */
async function chatViews(db, sessions, userId) {
  if (!sessions.length) return [];
  const ids = sessions.map((s) => s.session_id);
  const people = await persons(db, [...new Set(sessions.flatMap((s) => [s.initiator_id, s.receiver_id]))]);
  const { rows: last } = await db.query(
    `SELECT DISTINCT ON (session_id) * FROM messages
     WHERE session_id = ANY($1) ORDER BY session_id, message_id DESC`,
    [ids],
  );
  const { rows: unread } = await db.query(
    `SELECT m.session_id, count(*)::int AS n
     FROM messages m JOIN chat_sessions s ON s.session_id = m.session_id
     WHERE m.session_id = ANY($1) AND NOT m.is_read
       AND m.sender_role <> CASE WHEN s.initiator_id = $2 THEN 'i' ELSE 'r' END
     GROUP BY m.session_id`,
    [ids, userId],
  );
  const lastOf = new Map(last.map((m) => [m.session_id, m]));
  const unreadOf = new Map(unread.map((u) => [u.session_id, u.n]));
  return sessions.map((s) => {
    const role = roleOf(s, userId);
    const message = lastOf.get(s.session_id);
    return {
      session_id: s.session_id,
      status: s.status,
      created_at: s.created_at,
      updated_at: s.updated_at,
      initiator: people.get(s.initiator_id) ?? null,
      receiver: people.get(s.receiver_id) ?? null,
      my_role: role,
      other: people.get(role === 'i' ? s.receiver_id : s.initiator_id) ?? null,
      last_message: message ? messageView(message, role) : null,
      unread: unreadOf.get(s.session_id) ?? 0,
    };
  });
}

async function chatView(db, session, userId) {
  return (await chatViews(db, [session], userId))[0];
}

/** The caller's session, locked for the change; someone else's is "not found" (ids don't leak). */
async function ownSession(db, user, sessionId, { lock = false } = {}) {
  const { rows } = await db.query(
    `SELECT * FROM chat_sessions WHERE session_id = $1 AND $2 IN (initiator_id, receiver_id)${lock ? ' FOR UPDATE' : ''}`,
    [Number(sessionId) || 0, user.user_id],
  );
  if (!rows[0]) throw notFound('That conversation does not exist.');
  return rows[0];
}

async function addMessage(db, session, userId, content) {
  const { rows } = await db.query(
    `INSERT INTO messages (session_id, sender_role, content) VALUES ($1, $2, $3) RETURNING *`,
    [session.session_id, roleOf(session, userId), content],
  );
  await db.query('UPDATE chat_sessions SET updated_at = $2 WHERE session_id = $1', [session.session_id, rows[0].created_at]);
  return rows[0];
}

export async function listChats(user) {
  const { rows } = await pool.query(
    `SELECT * FROM chat_sessions WHERE $1 IN (initiator_id, receiver_id)
     ORDER BY updated_at DESC, session_id DESC`,
    [user.user_id],
  );
  return { chats: await chatViews(pool, rows, user.user_id) };
}

// "Contact support": distribute across active staff by fewest open sessions,
// preferring admins on ties so no single staff member gets every chat (D-115).
async function supportDesk(db) {
  const { rows } = await db.query(
    `SELECT s.user_id
     FROM staff s
     JOIN users u ON u.user_id = s.user_id
     LEFT JOIN chat_sessions cs
       ON cs.status = 'open' AND (cs.initiator_id = s.user_id OR cs.receiver_id = s.user_id)
     WHERE u.is_active
     GROUP BY s.user_id, s.role
     ORDER BY count(cs.session_id) ASC, (s.role = 'admin') DESC, s.user_id ASC
     LIMIT 1`,
  );
  return rows[0]?.user_id ?? null;
}

export async function startChat(user, body) {
  if (blank(body.content)) throw unprocessable('Write a message first.', { content: 'Write a message first.' });
  return withTransaction(async (db) => {
    const to = body.to_support ? await supportDesk(db) : Number(body.receiver_id);
    if (to === user.user_id) {
      const message = "You can't start a conversation with yourself.";
      throw unprocessable(message, { receiver_id: message });
    }
    const { rows: found } = Number.isInteger(to)
      ? await db.query('SELECT user_id, is_active FROM users WHERE user_id = $1', [to])
      : { rows: [] };
    if (!found[0]) throw unprocessable('That person is not on TechSync.', { receiver_id: 'That person is not on TechSync.' });
    if (!found[0].is_active) {
      throw unprocessable('That account is disabled, so it can’t receive messages.', { receiver_id: 'That account is disabled.' });
    }
    // One open session per pair, whoever started it (CONTRACT.md "POST /chats").
    const pair = [user.user_id, to].sort((a, b) => a - b);
    await db.query('SELECT pg_advisory_xact_lock($1, $2)', pair);
    const { rows: open } = await db.query(
      `SELECT * FROM chat_sessions
       WHERE status = 'open' AND ((initiator_id = $1 AND receiver_id = $2) OR (initiator_id = $2 AND receiver_id = $1))
       ORDER BY session_id LIMIT 1`,
      [user.user_id, to],
    );
    let session = open[0];
    const created = !session;
    if (created) {
      session = (await db.query(
        'INSERT INTO chat_sessions (initiator_id, receiver_id) VALUES ($1, $2) RETURNING *',
        [user.user_id, to],
      )).rows[0];
    }
    await addMessage(db, session, user.user_id, String(body.content).trim());
    const fresh = (await db.query('SELECT * FROM chat_sessions WHERE session_id = $1', [session.session_id])).rows[0];
    return { created, chat: await chatView(db, fresh, user.user_id) };
  });
}

export async function readMessages(user, sessionId) {
  return withTransaction(async (db) => {
    const session = await ownSession(db, user, sessionId);
    const role = roleOf(session, user.user_id);
    await db.query(
      'UPDATE messages SET is_read = true WHERE session_id = $1 AND sender_role <> $2 AND NOT is_read',
      [session.session_id, role],
    );
    const { rows } = await db.query('SELECT * FROM messages WHERE session_id = $1 ORDER BY message_id', [session.session_id]);
    return { chat: await chatView(db, session, user.user_id), messages: rows.map((m) => messageView(m, role)) };
  });
}

export async function sendMessage(user, sessionId, body) {
  return withTransaction(async (db) => {
    const session = await ownSession(db, user, sessionId, { lock: true });
    if (session.status !== 'open') {
      throw unprocessable(`This conversation is ${session.status}, so no new messages can be sent.`);
    }
    if (blank(body.content)) throw unprocessable('Write a message first.', { content: 'Write a message first.' });
    const message = await addMessage(db, session, user.user_id, String(body.content).trim());
    const fresh = (await db.query('SELECT * FROM chat_sessions WHERE session_id = $1', [session.session_id])).rows[0];
    return { message: messageView(message, roleOf(session, user.user_id)), chat: await chatView(db, fresh, user.user_id) };
  });
}

export async function moveChat(user, sessionId, status) {
  return withTransaction(async (db) => {
    const session = await ownSession(db, user, sessionId, { lock: true });
    if (!STATUSES.includes(status)) throw unprocessable('Pick closed or archived.', { status: 'Pick closed or archived.' });
    if (!MOVES[session.status].includes(status)) {
      throw unprocessable(`This conversation is ${session.status}, so it can’t be ${status === 'open' ? 'reopened' : `made ${status}`}.`);
    }
    const { rows } = await db.query(
      'UPDATE chat_sessions SET status = $2, updated_at = now() WHERE session_id = $1 RETURNING *',
      [session.session_id, status],
    );
    return { chat: await chatView(db, rows[0], user.user_id) };
  });
}
