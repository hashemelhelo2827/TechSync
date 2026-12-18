// Notifications (docs/api/CONTRACT.md "Notifications"; D-106): who gets which
// row as a job, a booking, an order and an award happen, and the three
// endpoints that read them and mark them read.

import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  bearer,
  closeDatabase,
  makeService,
  makeSlot,
  pool,
  resetDatabase,
  signInStaff,
  signUpCustomer,
  signUpTechnician,
  uniqueName,
} from './helpers.js';

beforeEach(async () => {
  await resetDatabase();
  await pool.query('TRUNCATE badges, challenges, rewards, tiers RESTART IDENTITY CASCADE');
  await pool.query("INSERT INTO tiers (tier_name, min_lifetime_points) VALUES ('Bronze', 0), ('Silver', 300), ('Gold', 800)");
});
after(closeDatabase);

const send = (method, path, token) => {
  const r = request(app)[method](path);
  return token ? r.set(bearer(token)) : r;
};
const where = { location_governorate: 'Cairo', location_street: '3 Baghdad St' };
const kinds = async (token) => (await send('get', '/me/notifications', token).expect(200)).body.notifications.map((n) => n.kind);

async function postedRequest(customer) {
  const { service } = await makeService({ category: uniqueName('Plumbing') });
  const res = await send('post', '/requests', customer.token).send({ service_id: service.service_id, priority_level: 'normal', ...where }).expect(201);
  return res.body.request.service_request_id;
}

describe('who is told what', () => {
  test('a posted job: the customer hears of the bid and the completion, the technician of the win and the release', async () => {
    const customer = await signUpCustomer();
    const tech = await signUpTechnician();
    const id = await postedRequest(customer);

    const bid = (await send('post', `/requests/${id}/bids`, tech.token).send({ bid_type: 'fixed', proposed_price: 400, estimated_minutes: 60 }).expect(201)).body.bid;
    const first = await send('get', '/me/notifications', customer.token).expect(200);
    assert.equal(first.body.unread, 1);
    assert.deepEqual(first.body.notifications[0].payload, { service_request_id: id, bid_id: bid.bid_id });
    assert.equal(first.body.notifications[0].kind, 'bid_received');
    assert.equal(first.body.notifications[0].is_read, false);

    await send('post', `/bids/${bid.bid_id}/accept`, customer.token).expect(200);
    await send('post', `/requests/${id}/pay`, customer.token).send({ method: 'card' }).expect(201);
    await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'in_progress' }).expect(200);
    await send('post', `/jobs/${id}/invoice`, tech.token).expect(201);
    await send('patch', `/jobs/${id}/status`, tech.token).send({ status: 'completed' }).expect(200);

    assert.deepEqual(await kinds(customer.token), ['job_completed', 'bid_received']);
    assert.deepEqual(await kinds(tech.token), ['payment_released', 'bid_accepted']);
  });

  test('a direct booking: the customer hears that it was accepted, or turned down', async () => {
    const customer = await signUpCustomer();
    const tech = await signUpTechnician();
    const { service } = await makeService({ category: uniqueName('Electrical') });
    for (const answer of ['accept', 'decline']) {
      const slot = await makeSlot(tech.user.user_id, { daysAhead: answer === 'accept' ? 2 : 3 });
      const id = (await send('post', '/requests', customer.token).send({ service_id: service.service_id, slot_id: slot.slot_id, priority_level: 'normal', ...where }).expect(201))
        .body.request.service_request_id;
      const body = answer === 'accept' ? { proposed_price: 300, estimated_minutes: 45 } : {};
      const res = await send('post', `/requests/${id}/${answer}`, tech.token).send(body);
      assert.ok([200, 204].includes(res.status), `${answer}: ${res.status}`);
    }
    assert.deepEqual(await kinds(customer.token), ['booking_declined', 'booking_accepted']);
  });

  test('an award: a badge, and the tier it lifts the account into', async () => {
    const tech = await signUpTechnician();
    await pool.query('UPDATE users SET is_verified = true WHERE user_id = $1', [tech.user.user_id]);
    await pool.query(
      `INSERT INTO badges (name, icon_url, criteria, category, metric, threshold, points_value, tier_label)
       VALUES ('Verified test', '/badges/verified-test.svg', 'Be verified.', 'technician', 'verified', 1, 320, 'Bronze')`,
    );
    await send('get', '/me/badges', tech.token).expect(200);

    const res = await send('get', '/me/notifications', tech.token).expect(200);
    const byKind = Object.fromEntries(res.body.notifications.map((n) => [n.kind, n.payload]));
    assert.equal(byKind.badge_earned.name, 'Verified test');
    assert.deepEqual(byKind.tier_changed, { tier_name: 'Silver' });

    // Reading again grants nothing new, so nothing new is written.
    await send('get', '/me/points', tech.token).expect(200);
    assert.equal((await kinds(tech.token)).length, 2);
  });

  test('a finished challenge', async () => {
    const tech = await signUpTechnician();
    const customer = await signUpCustomer();
    const { rows } = await pool.query(
      `INSERT INTO challenges (title, metric, target_value, reward_points, starts_at, ends_at)
       VALUES ('Review once', 'reviews_written', 1, 50, now() - interval '1 day', now() + interval '9 days') RETURNING challenge_id`,
    );
    await send('post', `/challenges/${rows[0].challenge_id}/join`, customer.token).expect(201);
    await pool.query(
      `INSERT INTO reviews (reviewer_id, technician_id, rating, comment) VALUES ($1, $2, 5, 'Great work.')`,
      [customer.user.user_id, tech.user.user_id],
    );
    await send('get', '/challenges', customer.token).expect(200);
    const res = await send('get', '/me/notifications', customer.token).expect(200);
    assert.deepEqual(res.body.notifications.find((n) => n.kind === 'challenge_completed').payload, { challenge_id: rows[0].challenge_id, title: 'Review once' });
  });
});

describe('the endpoints', () => {
  test('need a token, and staff have an empty list', async () => {
    await send('get', '/me/notifications').expect(401);
    await send('patch', '/me/notifications/1').send({ is_read: true }).expect(401);
    await send('post', '/me/notifications/read-all').expect(401);
    const staff = await signInStaff();
    const res = await send('get', '/me/notifications', staff).expect(200);
    assert.deepEqual(res.body, { notifications: [], unread: 0 });
  });

  test('mark one read, refuse someone else\'s, then mark all read', async () => {
    const customer = await signUpCustomer();
    const other = await signUpCustomer();
    for (const kind of ['job_completed', 'booking_accepted']) {
      await pool.query("INSERT INTO notifications (user_id, kind, payload) VALUES ($1, $2, '{\"service_request_id\": 1}')", [customer.user.user_id, kind]);
    }
    const [newest] = (await send('get', '/me/notifications', customer.token)).body.notifications;

    const bad = await send('patch', `/me/notifications/${newest.notification_id}`, customer.token).send({ is_read: 'yes' }).expect(422);
    assert.equal(bad.body.error.message, 'Some details need fixing.');
    assert.equal(bad.body.error.fields.is_read, 'Send true or false.');

    const notMine = await send('patch', `/me/notifications/${newest.notification_id}`, other.token).send({ is_read: true }).expect(404);
    assert.equal(notMine.body.error.message, 'No notification with that number.');
    await send('patch', '/me/notifications/abc', customer.token).send({ is_read: true }).expect(404);

    const one = await send('patch', `/me/notifications/${newest.notification_id}`, customer.token).send({ is_read: true }).expect(200);
    assert.equal(one.body.notification.is_read, true);
    assert.equal(one.body.unread, 1);

    assert.deepEqual((await send('post', '/me/notifications/read-all', customer.token).expect(200)).body, { unread: 0 });
    assert.equal((await send('get', '/me/notifications', customer.token)).body.unread, 0);
  });
});
