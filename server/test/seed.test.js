// The demo seed (db/seed/demo.mjs, D-097) meets PLAN.md §3.4: at least the
// counts listed there, every request status and every review subject, and
// every account can sign in with DEMO_PASSWORD. It runs on the test database
// inside one transaction that is rolled back, the way the seed runner calls it,
// so the other suites never see the demo rows.

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, test } from 'node:test';
import bcrypt from 'bcryptjs';
import { closeDatabase, pool, resetDatabase } from './helpers.js';

after(closeDatabase);

const ROOT = new URL('../../', import.meta.url);

// PLAN.md §3.4 (with D-087's and D-097's corrections), as minimums.
const AT_LEAST = {
  customers: 4, technicians: 6, companies: 2, staff: 3, vehicles: 8, household_assets: 3,
  service_requests: 20, bids: 30, orders: 12, order_items: 25, payments: 20, reviews: 25,
  chat_sessions: 12, messages: 40, support_tickets: 5, disputes: 3,
  categories: 5, services: 10, parts: 15, badges: 18, tiers: 4, challenges: 6, rewards: 8,
};

test('the demo seed loads in one transaction and meets PLAN.md §3.4', async () => {
  await resetDatabase();
  process.env.DEMO_PASSWORD ??= 'demo-seed-test-only';
  const { default: seedDemo } = await import(new URL('db/seed/demo.mjs', ROOT));
  const reference = await readFile(new URL('db/seed/001_reference.sql', ROOT), 'utf8');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(reference);
    await seedDemo(client);

    for (const [table, min] of Object.entries(AT_LEAST)) {
      const { rows } = await client.query(`SELECT count(*)::int AS n FROM ${table}`);
      assert.ok(rows[0].n >= min, `${table}: ${rows[0].n} rows, PLAN.md §3.4 asks for ${min}`);
    }
    const { rows: roles } = await client.query('SELECT role, count(*)::int AS n FROM staff GROUP BY role ORDER BY role');
    assert.deepEqual(roles, [{ role: 'admin', n: 1 }, { role: 'support', n: 2 }]);

    const { rows: statuses } = await client.query('SELECT DISTINCT status FROM service_requests ORDER BY status');
    assert.deepEqual(statuses.map((r) => r.status), ['assigned', 'cancelled', 'completed', 'in_progress', 'open']);
    const { rows: subjects } = await client.query(
      `SELECT count(customer_id)::int AS customer, count(technician_id)::int AS technician, count(company_id)::int AS company,
              count(part_id)::int AS part, count(service_id)::int AS service FROM reviews`,
    );
    assert.ok(Object.values(subjects[0]).every((n) => n > 0), JSON.stringify(subjects[0]));

    // the first admin is made as a deployment makes it, and leaves its audit row
    const { rows: audit } = await client.query("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'create_admin'");
    assert.equal(audit[0].n, 1);

    // one hash of DEMO_PASSWORD for every account
    const { rows: hashes } = await client.query('SELECT DISTINCT hashed_password FROM users');
    assert.equal(hashes.length, 1);
    assert.ok(await bcrypt.compare(process.env.DEMO_PASSWORD, hashes[0].hashed_password));

    // a second run changes nothing
    const before = (await client.query('SELECT count(*)::int AS n FROM users')).rows[0].n;
    await seedDemo(client);
    assert.equal((await client.query('SELECT count(*)::int AS n FROM users')).rows[0].n, before);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
