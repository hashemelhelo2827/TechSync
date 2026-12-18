// Messages (PLAN.md §4 "Common"; docs/api/CONTRACT.md "Chats"; D-072,
// D-075). Lane-owner coverage; the graded peer suite is
// routes.youssef.test.js (PLAN.md §10.3 row 4a).

import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
  pool,
  resetDatabase,
  signInStaff,
  signUpCompany,
  signUpCustomer,
  signUpTechnician,
} from './helpers.js';

beforeEach(resetDatabase);
after(closeDatabase);

const get = (path, token) => request(app).get(path).set(bearer(token));
const post = (path, token) => request(app).post(path).set(bearer(token));
const patch = (path, token) => request(app).patch(path).set(bearer(token));

describe('starting a conversation', () => {
  test('creates the session and its first message together', async () => {
    const a = await signUpCustomer();
    const b = await signUpTechnician();
    const res = await post('/chats', a.token).send({ receiver_id: b.user.user_id, content: '  Hello  ' }).expect(201);
    const chat = res.body.chat;
    assert.equal(chat.my_role, 'i');
    assert.equal(chat.other.user_id, b.user.user_id);
    assert.equal(chat.last_message.content, 'Hello');
    assert.equal(chat.last_message.message_id, 1);
    assert.equal(chat.last_message.mine, true);
    assert.equal(chat.unread, 0);

    const theirs = await get('/chats', b.token).expect(200);
    assert.equal(theirs.body.chats[0].my_role, 'r');
    assert.equal(theirs.body.chats[0].unread, 1);
  });

  test('reuses the open session between the same two people, whoever writes', async () => {
    const a = await signUpCustomer();
    const b = await signUpCompany();
    const first = await post('/chats', a.token).send({ receiver_id: b.user.user_id, content: 'One' }).expect(201);
    const reply = await post('/chats', b.token).send({ receiver_id: a.user.user_id, content: 'Two' }).expect(200);
    assert.equal(reply.body.chat.session_id, first.body.chat.session_id);
    assert.equal(reply.body.chat.last_message.message_id, 2);
    assert.equal(reply.body.chat.last_message.sender_role, 'r');
    assert.equal(reply.body.chat.other.company_name, null);
  });

  test('refuses a blank message, yourself, an unknown or a disabled account', async () => {
    const a = await signUpCustomer();
    const b = await signUpCustomer();
    await pool.query('UPDATE users SET is_active = false WHERE user_id = $1', [b.user.user_id]);
    const fieldsOf = async (body) => Object.keys((await post('/chats', a.token).send(body).expect(422)).body.error.fields);
    assert.deepEqual(await fieldsOf({ receiver_id: b.user.user_id, content: ' ' }), ['content']);
    assert.deepEqual(await fieldsOf({ receiver_id: a.user.user_id, content: 'hi' }), ['receiver_id']);
    assert.deepEqual(await fieldsOf({ receiver_id: 999999, content: 'hi' }), ['receiver_id']);
    assert.deepEqual(await fieldsOf({ receiver_id: b.user.user_id, content: 'hi' }), ['receiver_id']);
  });

  test('to_support reaches a staff account', async () => {
    const staff = await signInStaff();
    const a = await signUpCustomer();
    const res = await post('/chats', a.token).send({ to_support: true, content: 'Help' }).expect(201);
    assert.equal(res.body.chat.other.user_type, 'staff');
    const desk = await get('/chats', staff).expect(200);
    assert.equal(desk.body.chats.length, 1);
  });
});

describe('reading and writing', () => {
  test('reading marks the other side read; an outsider gets 404', async () => {
    const a = await signUpCustomer();
    const b = await signUpTechnician();
    const outsider = await signUpCustomer();
    const { body } = await post('/chats', a.token).send({ receiver_id: b.user.user_id, content: 'Hi' }).expect(201);
    const id = body.chat.session_id;
    await post(`/chats/${id}/messages`, a.token).send({ content: 'Are you free?' }).expect(201);

    const read = await get(`/chats/${id}/messages`, b.token).expect(200);
    assert.deepEqual(read.body.messages.map((m) => [m.message_id, m.mine]), [[1, false], [2, false]]);
    assert.equal(read.body.chat.unread, 0);
    const { rows } = await pool.query('SELECT bool_and(is_read) AS all_read FROM messages WHERE session_id = $1', [id]);
    assert.equal(rows[0].all_read, true);

    await get(`/chats/${id}/messages`, outsider.token).expect(404);
    await post(`/chats/${id}/messages`, outsider.token).send({ content: 'x' }).expect(404);
  });

  test('a new message moves the session to the top of the list', async () => {
    const a = await signUpCustomer();
    const b = await signUpTechnician();
    const c = await signUpTechnician();
    const older = await post('/chats', a.token).send({ receiver_id: b.user.user_id, content: '1' }).expect(201);
    await post('/chats', a.token).send({ receiver_id: c.user.user_id, content: '2' }).expect(201);
    await post(`/chats/${older.body.chat.session_id}/messages`, a.token).send({ content: '3' }).expect(201);
    const list = await get('/chats', a.token).expect(200);
    assert.equal(list.body.chats[0].session_id, older.body.chat.session_id);
  });
});

describe('closing and archiving (Q-012)', () => {
  test('open -> closed -> archived; nothing reopens and closed takes no messages', async () => {
    const a = await signUpCustomer();
    const b = await signUpTechnician();
    const { body } = await post('/chats', a.token).send({ receiver_id: b.user.user_id, content: 'Hi' }).expect(201);
    const id = body.chat.session_id;

    const bad = await patch(`/chats/${id}`, a.token).send({ status: 'gone' }).expect(422);
    assert.ok(bad.body.error.fields.status);
    await patch(`/chats/${id}`, b.token).send({ status: 'closed' }).expect(200);
    const sent = await post(`/chats/${id}/messages`, a.token).send({ content: 'x' }).expect(422);
    assert.equal(sent.body.error.message, 'This conversation is closed, so no new messages can be sent.');
    await patch(`/chats/${id}`, a.token).send({ status: 'open' }).expect(422);
    const archived = await patch(`/chats/${id}`, a.token).send({ status: 'archived' }).expect(200);
    assert.equal(archived.body.chat.status, 'archived');

    const fresh = await post('/chats', a.token).send({ receiver_id: b.user.user_id, content: 'Again' }).expect(201);
    assert.notEqual(fresh.body.chat.session_id, id);
  });
});
