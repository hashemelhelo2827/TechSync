// Royal Points (PLAN.md §5; docs/api/CONTRACT.md "Points and badges"):
// points and badges, the leaderboard, challenges, rewards. Lane-owner
// coverage; the graded peer suite is routes.youssef.test.js (§10.3 row 4a).
//
// The test database is migrated but not seeded, so each test writes the
// badges, tiers, challenges and rewards it needs.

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
  uniqueName,
} from './helpers.js';

const get = (path, token) => request(app).get(path).set(bearer(token));
const post = (path, token) => request(app).post(path).set(bearer(token));

beforeEach(async () => {
  await resetDatabase();
  await pool.query('TRUNCATE badges, challenges, rewards, tiers RESTART IDENTITY CASCADE');
  await pool.query("INSERT INTO tiers (tier_name, min_lifetime_points) VALUES ('Bronze', 0), ('Silver', 300), ('Gold', 800)");
});
after(closeDatabase);

const award = (userId, delta, source = 'user_badges') =>
  pool.query("INSERT INTO points_ledger (user_id, delta, reason, source_type, source_id) VALUES ($1, $2, 'test', $3, 1)", [userId, delta, source]);

const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();

async function challenge(metric, { from = -1, to = 10, target = 1, reward = 70 } = {}) {
  const { rows } = await pool.query(
    'INSERT INTO challenges (title, metric, target_value, reward_points, starts_at, ends_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING challenge_id',
    [uniqueName('Challenge'), metric, target, reward, day(from), day(to)],
  );
  return rows[0].challenge_id;
}

async function reward(appliesTo, { cost = 50, stock = 5 } = {}) {
  const { rows } = await pool.query(
    'INSERT INTO rewards (name, point_cost, discount_egp, applies_to, stock) VALUES ($1, $2, 25, $3, $4) RETURNING reward_id',
    [uniqueName('Reward'), cost, appliesTo, stock],
  );
  return rows[0].reward_id;
}

describe('who may use points', () => {
  test('staff get 403 on every points endpoint', async () => {
    const staff = await signInStaff();
    for (const path of ['/me/points', '/me/badges', '/leaderboard', '/challenges', '/rewards']) {
      const res = await get(path, staff).expect(403);
      assert.equal(res.body.error.message, 'Points are for customer, technician and company accounts.');
    }
    await post('/rewards/1/redeem', staff).expect(403);
  });
});

describe('GET /me/points and /me/badges', () => {
  test('a badge the account qualifies for is granted on read, once', async () => {
    const tech = await signUpTechnician();
    await pool.query('UPDATE users SET is_verified = true WHERE user_id = $1', [tech.user.user_id]);
    const { rows } = await pool.query(
      `INSERT INTO badges (name, icon_url, criteria, category, metric, threshold, points_value, tier_label)
       VALUES ('Verified test', '/badges/verified-test.svg', 'Be verified.', 'technician', 'verified', 1, 320, 'Bronze') RETURNING badge_id`,
    );

    const first = await get('/me/badges', tech.token).expect(200);
    assert.deepEqual(first.body.earned_now, [rows[0].badge_id]);
    assert.equal(first.body.badges[0].progress, 1);
    assert.equal(first.body.badges[0].earned.points_awarded, 320);
    assert.match(first.body.badges[0].earned.earned_date, /^\d{4}-\d{2}-\d{2}$/);

    const again = await get('/me/points', tech.token).expect(200);
    assert.deepEqual(again.body.earned_now, []);
    assert.equal(again.body.balance, 320);
    assert.equal(again.body.lifetime, 320);
    assert.equal(again.body.tier.tier_name, 'Silver');
    assert.equal(again.body.next_tier.tier_name, 'Gold');
    assert.deepEqual(again.body.tiers.map((t) => t.tier_name), ['Bronze', 'Silver', 'Gold']);
    assert.equal(again.body.ledger[0].reason, 'Badge earned: Verified test');
  });

  test('spending lowers the balance, never the lifetime or the tier', async () => {
    const customer = await signUpCustomer();
    await award(customer.user.user_id, 400);
    await award(customer.user.user_id, -300, 'redemptions');
    const res = await get('/me/points', customer.token).expect(200);
    assert.deepEqual([res.body.balance, res.body.lifetime, res.body.tier.tier_name], [100, 400, 'Silver']);
  });
});

describe('GET /leaderboard', () => {
  test('competition ranking within one account type; 422 for another type', async () => {
    const [a, b, c, d] = [await signUpCustomer(), await signUpCustomer(), await signUpCustomer(), await signUpCustomer({ address_governorate: 'Giza' })];
    await award(a.user.user_id, 90);
    await award(b.user.user_id, 50);
    await award(c.user.user_id, 50);
    await award(d.user.user_id, 10);
    const tech = await signUpTechnician();
    await award(tech.user.user_id, 500);

    const res = await get('/leaderboard', a.token).expect(200);
    assert.equal(res.body.role, 'customer');
    assert.deepEqual(res.body.rows.map((r) => r.rank), [1, 2, 2, 4]);
    assert.equal(res.body.me.user.user_id, a.user.user_id);
    assert.deepEqual(res.body.governorates, ['Cairo', 'Giza']);

    const giza = await get('/leaderboard?governorate=Giza&period=all', a.token).expect(200);
    assert.deepEqual(giza.body.rows.map((r) => r.user.user_id), [d.user.user_id]);
    assert.equal(giza.body.me, null);
    assert.equal(giza.body.from, null);

    const bad = await get('/leaderboard?role=staff', a.token).expect(422);
    assert.ok(bad.body.error.fields.role);
  });
});

describe('challenges', () => {
  test('only the metric’s audience sees and joins one; ended is 422, twice is 409', async () => {
    const customer = await signUpCustomer();
    const forTechs = await challenge('jobs_completed');
    const open = await challenge('reviews_written', { from: 2, to: 9 });
    const ended = await challenge('orders_delivered', { from: -9, to: -2 });

    const list = await get('/challenges', customer.token).expect(200);
    assert.deepEqual(list.body.challenges.map((c) => c.state), ['upcoming', 'ended']);
    await post(`/challenges/${forTechs}/join`, customer.token).expect(404);
    await post(`/challenges/${ended}/join`, customer.token).expect(422);
    const joined = await post(`/challenges/${open}/join`, customer.token).expect(201);
    assert.equal(joined.body.challenge.joined.progress, 0);
    await post(`/challenges/${open}/join`, customer.token).expect(409);
  });

  test('reaching the target pays the reward once and reports it in paid_now', async () => {
    const customer = await signUpCustomer();
    const tech = await signUpTechnician();
    const id = await challenge('reviews_written', { reward: 70 });
    await post(`/challenges/${id}/join`, customer.token).expect(201);
    await pool.query('INSERT INTO reviews (reviewer_id, rating, technician_id) VALUES ($1, 5, $2)', [customer.user.user_id, tech.user.user_id]);

    const paid = await get('/challenges', customer.token).expect(200);
    assert.deepEqual(paid.body.paid_now, [id]);
    assert.ok(paid.body.challenges[0].joined.completed_at);
    const points = await get('/me/points', customer.token).expect(200);
    assert.deepEqual(points.body.paid_now, []);
    assert.equal(points.body.balance, 70);
    assert.equal(points.body.ledger[0].source_type, 'user_challenges');
  });
});

describe('rewards', () => {
  test('each account type sees the kinds it can use', async () => {
    const services = await reward('services');
    const orders = await reward('orders');
    const payouts = await reward('payouts');
    const ids = async (token) => (await get('/rewards', token).expect(200)).body.rewards.map((r) => r.reward_id).sort();
    assert.deepEqual(await ids((await signUpCustomer()).token), [services, orders].sort());
    assert.deepEqual(await ids((await signUpTechnician()).token), [orders]);
    assert.deepEqual(await ids((await signUpCompany()).token), [payouts]);
  });

  test('redeeming spends the points, takes one from stock and leaves a pending redemption', async () => {
    const customer = await signUpCustomer();
    const id = await reward('services', { cost: 50, stock: 1 });
    await award(customer.user.user_id, 120);

    const res = await post(`/rewards/${id}/redeem`, customer.token).expect(201);
    assert.equal(res.body.balance, 70);
    assert.equal(res.body.redemption.status, 'pending');
    assert.equal(res.body.redemption.payment, null);
    assert.equal(res.body.redemption.reward.reward_id, id);

    const { rows } = await pool.query('SELECT stock FROM rewards WHERE reward_id = $1', [id]);
    assert.equal(rows[0].stock, 0);
    const ledger = await pool.query("SELECT delta, reason FROM points_ledger WHERE user_id = $1 AND source_type = 'redemptions'", [customer.user.user_id]);
    assert.equal(ledger.rows[0].delta, -50);
    assert.match(ledger.rows[0].reason, /^Reward: /);

    await post(`/rewards/${id}/redeem`, customer.token).expect(409);
    const list = await get('/rewards', customer.token).expect(200);
    assert.equal(list.body.redemptions.length, 1);
  });

  test('a short balance is 422, the wrong account type 403, an unknown reward 404', async () => {
    const customer = await signUpCustomer();
    const cheap = await reward('services', { cost: 80 });
    const payouts = await reward('payouts');
    await award(customer.user.user_id, 30);
    const short = await post(`/rewards/${cheap}/redeem`, customer.token).expect(422);
    assert.equal(short.body.error.message, 'You need 50 more points for this reward.');
    const wrong = await post(`/rewards/${payouts}/redeem`, customer.token).expect(403);
    assert.equal(wrong.body.error.message, 'Only companies are paid out, so only they can use this reward.');
    await post('/rewards/999999/redeem', customer.token).expect(404);
  });
});
