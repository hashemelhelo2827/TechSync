// demo.mjs — the demo half of the seed (PLAN.md §3.4; runner: db/scripts/seed.js).
//
// The demo is the frontend fake API's own data (`client/src/mocks/seed.js`,
// D-033), loaded into the real tables, so the client shows the same people,
// jobs, orders and chats whichever API it talks to. On top of it this file adds
// the rows PLAN.md §3.4 counts that the fake API does not have: two support
// staff, eight vehicles and three household assets, nine more requests with
// their bids, events, payments and invoices, and thirteen more reviews, so
// every review subject appears (D-097).
//
// How rows go in: the fake API numbers its rows itself, the database generates
// its own keys. Reference rows (categories, services, parts, badges, tiers,
// challenges, rewards) are already loaded by 001_reference.sql and are matched
// by natural key. Every other row is inserted without its identity key, and the
// key Postgres returns is remembered. Foreign keys are read from the catalog,
// so each fake id is translated through the table it points at.
//
// Contract with the runner: called inside its transaction; never COMMIT or
// ROLLBACK here. DEMO_PASSWORD is hashed once, at seed time, for every account.
// The first admin is made by sp_create_admin, as the real first admin is.
// Refuses to run twice: it stops, changing nothing, when the demo admin exists.

import bcrypt from 'bcryptjs';
import { seed as fakeSeed } from '../../client/src/mocks/seed.js';

const ADMIN_EMAIL = 'nour.hassan@techsync.test';

// Already in the database (001_reference.sql), matched on these natural keys.
const REFERENCE = {
  categories: ['category_id', (r) => r.name],
  services: ['service_id', (r) => r.name],
  parts: ['part_id', (r) => `${r.brand}|${r.model_number}`],
  badges: ['badge_id', (r) => r.name],
  challenges: ['challenge_id', (r) => r.title],
  rewards: ['reward_id', (r) => r.name],
  tiers: ['tier_name', (r) => r.tier_name],
  point_rules: [null, null],
};

export default async function seed(client) {
  const { rows: done } = await client.query('SELECT 1 FROM users WHERE email = $1', [ADMIN_EMAIL]);
  if (done.length) {
    console.log('[seed] demo    already loaded, skipped');
    return;
  }

  const t = topUp(fakeSeed());
  const hash = await bcrypt.hash(process.env.DEMO_PASSWORD, 10);
  const schema = await readSchema(client);
  const ids = await referenceIds(client, t);

  // Tables in foreign-key order, ignoring self references.
  // Notifications go last: their payloads name rows of other tables (D-106).
  const order = topoSort(Object.keys(t).filter((name) => schema.columns.has(name) && !(name in REFERENCE)), schema)
    .sort((a, b) => (a === 'notifications') - (b === 'notifications'));

  for (const table of order) {
    for (let row of t[table]) {
      if (table === 'users' && t.staff.some((s) => s.user_id === row.user_id && s.role === 'admin')) {
        await createAdmin(client, t, row, hash, ids);
        continue;
      }
      if (table === 'staff' && ids.users.has(row.user_id) && t.staff.find((s) => s.user_id === row.user_id).role === 'admin') {
        continue; // sp_create_admin made it
      }
      if (table === 'notifications') row = { ...row, payload: payloadIds(ids, row.payload) };
      await insertRow(client, schema, ids, table, table === 'users' ? { ...row, hashed_password: hash } : row);
    }
  }

  // Each technician's rating is the mean of the reviews about them (the cache the
  // review endpoint keeps).
  await client.query(
    `UPDATE technicians t SET rating_cache = r.mean
     FROM (SELECT technician_id, round(avg(rating), 2) AS mean FROM reviews WHERE technician_id IS NOT NULL GROUP BY technician_id) r
     WHERE r.technician_id = t.user_id`,
  );

  const counts = await client.query(
    `SELECT (SELECT count(*) FROM users) AS users, (SELECT count(*) FROM service_requests) AS requests,
            (SELECT count(*) FROM bids) AS bids, (SELECT count(*) FROM reviews) AS reviews,
            (SELECT count(*) FROM messages) AS messages`,
  );
  console.log(`[seed] demo    ${JSON.stringify(counts.rows[0])}`);
}

// --- loading -------------------------------------------------------------

/** Columns, identity keys and foreign keys of every table in the public schema. */
async function readSchema(client) {
  const cols = await client.query(
    `SELECT table_name, column_name, is_identity = 'YES' AS identity
     FROM information_schema.columns WHERE table_schema = 'public' ORDER BY ordinal_position`,
  );
  const columns = new Map();
  const identity = new Map();
  for (const c of cols.rows) {
    if (!columns.has(c.table_name)) columns.set(c.table_name, []);
    columns.get(c.table_name).push(c.column_name);
    if (c.identity) identity.set(c.table_name, c.column_name);
  }
  // Every (table, column) → (referenced table, column), one pair per column of
  // each foreign key, composite ones included.
  const fks = await client.query(
    `SELECT cl.relname AS table_name, a.attname AS column_name, rcl.relname AS ref_table, ra.attname AS ref_column
     FROM pg_constraint c
     JOIN pg_class cl ON cl.oid = c.conrelid
     JOIN pg_class rcl ON rcl.oid = c.confrelid
     JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
     CROSS JOIN LATERAL unnest(c.conkey, c.confkey) AS k(col, refcol)
     JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.col
     JOIN pg_attribute ra ON ra.attrelid = c.confrelid AND ra.attnum = k.refcol
     WHERE c.contype = 'f'`,
  );
  const refs = new Map();
  for (const f of fks.rows) refs.set(`${f.table_name}.${f.column_name}`, `${f.ref_table}.${f.ref_column}`);
  return { columns, identity, refs };
}

/** Follows a column's foreign keys to the table whose generated key it holds. */
function rootOf(schema, table, column) {
  let at = `${table}.${column}`;
  for (let seen = 0; schema.refs.has(at) && seen < 10; seen++) {
    const next = schema.refs.get(at);
    if (next === at) break;
    at = next;
  }
  return at === `${table}.${column}` ? null : at.split('.')[0];
}

function topoSort(tables, schema) {
  const set = new Set(tables);
  const out = [];
  const state = new Map();
  const visit = (name) => {
    if (state.get(name) === 'done') return;
    if (state.get(name) === 'busy') return; // a cycle through a nullable FK; the self reference case
    state.set(name, 'busy');
    for (const col of schema.columns.get(name)) {
      const ref = schema.refs.get(`${name}.${col}`)?.split('.')[0];
      if (ref && ref !== name && set.has(ref)) visit(ref);
    }
    state.set(name, 'done');
    out.push(name);
  };
  tables.forEach(visit);
  return out;
}

/** The fake id → database id of each reference row, by natural key. */
async function referenceIds(client, t) {
  const ids = {};
  for (const [table, [key, natural]] of Object.entries(REFERENCE)) {
    ids[table] = new Map();
    if (!key || !t[table]) continue;
    const { rows } = await client.query(`SELECT * FROM ${table}`);
    const byNatural = new Map(rows.map((r) => [natural(r), r[key]]));
    for (const fake of t[table]) {
      const real = byNatural.get(natural(fake));
      if (real === undefined) throw new Error(`${table}: "${natural(fake)}" is in the fake API but not in 001_reference.sql`);
      ids[table].set(fake[key], real);
    }
  }
  return ids;
}

/** Translates a value through the id map of the table its column points at. */
function translate(schema, ids, table, column, value) {
  if (value === null || value === undefined) return value;
  const root = rootOf(schema, table, column);
  if (!root || !ids[root]) return value;
  if (!ids[root].has(value)) throw new Error(`${table}.${column} = ${value}: no ${root} row with that fake id`);
  return ids[root].get(value);
}

// A notification's payload holds ids with no foreign key; each key names its table.
const PAYLOAD_OF = { service_request_id: 'service_requests', bid_id: 'bids', order_id: 'orders', badge_id: 'badges', challenge_id: 'challenges' };

function payloadIds(ids, payload) {
  return Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, PAYLOAD_OF[k] ? ids[PAYLOAD_OF[k]].get(v) ?? v : v]));
}

// The ledger's `source_id` has no foreign key: its table is named by `source_type`.
const SOURCE_OF = { user_badges: 'badges', user_challenges: 'challenges', redemptions: 'redemptions' };

async function insertRow(client, schema, ids, table, row) {
  const key = schema.identity.get(table);
  const cols = schema.columns.get(table).filter((c) => c !== key && row[c] !== undefined && !(table === 'messages' && c === 'message_id'));
  const values = cols.map((c) => {
    if (table === 'points_ledger' && c === 'source_id') return ids[SOURCE_OF[row.source_type]]?.get(row.source_id) ?? row.source_id;
    const v = translate(schema, ids, table, c, row[c]);
    return v !== null && typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : v;
  });
  const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})${key ? ` RETURNING ${key}` : ''}`;
  try {
    const { rows } = await client.query(sql, values);
    if (key) {
      ids[table] ??= new Map();
      ids[table].set(row[key], rows[0][key]);
    }
  } catch (error) {
    error.message = `${table} ${JSON.stringify(row).slice(0, 160)}: ${error.message}`;
    throw error;
  }
}

/** The first admin, the way a deployment makes it (sp_create_admin, report §5 item 23). */
async function createAdmin(client, t, row, hash, ids) {
  const s = t.staff.find((x) => x.user_id === row.user_id);
  const actor = ids.users?.size ? [...ids.users.values()][0] : null;
  const { rows } = await client.query('SELECT sp_create_admin($1, $2, $3, $4, $5, $6, $7) AS id', [
    row.email, row.phone_number, hash, row.first_name, row.last_name, s.department_shift, actor,
  ]);
  await client.query(
    `UPDATE users SET address_governorate = $2, is_verified = $3, is_active = $4, created_at = $5, updated_at = $6 WHERE user_id = $1`,
    [rows[0].id, row.address_governorate, row.is_verified, row.is_active, row.created_at, row.updated_at],
  );
  if (s.receiving_bank_account || s.receiving_wallet_number) {
    await client.query(
      `UPDATE staff
       SET receiving_bank_label = $2, receiving_bank_account = $3,
           receiving_wallet_label = $4, receiving_wallet_number = $5
       WHERE user_id = $1`,
      [
        rows[0].id,
        s.receiving_bank_label ?? null,
        s.receiving_bank_account ?? null,
        s.receiving_wallet_label ?? null,
        s.receiving_wallet_number ?? null,
      ],
    );
  }
  ids.users ??= new Map();
  ids.users.set(row.user_id, rows[0].id);
}

// --- the rows PLAN.md §3.4 counts beyond the fake API ----------------------

const next = (rows, key) => rows.reduce((m, r) => Math.max(m, r[key]), 0) + 1;
const plusHours = (iso, h) => new Date(new Date(iso).getTime() + h * 3_600_000).toISOString();

function topUp(t) {
  const at = '2026-11-02T09:00:00.000Z';
  // Karim Adel is an admin; Dina Samir is support (D-116).
  for (const [first_name, last_name, email, phone_number, shift, role] of [
    ['Karim', 'Adel', 'karim.adel@techsync.test', '010 0000 0002', 'Admin, day shift', 'admin'],
    ['Dina', 'Samir', 'dina.samir@techsync.test', '010 0000 0003', 'Support, evening shift', 'support'],
  ]) {
    const user_id = next(t.users, 'user_id');
    t.users.push({
      user_id, user_type: 'staff', email, phone_number, hashed_password: null, first_name, last_name,
      address_governorate: 'Cairo', address_district: null, address_city: null, address_street: null, bio: null,
      is_verified: true, is_active: true, created_at: at, updated_at: at,
    });
    t.staff.push({ user_id, role, privilege: role === 'admin' ? 'full' : 'standard', department_shift: shift });
  }

  // Eight cars and three appliances, owned by the four customers (report §3.12 rows 10–12).
  t.assets = [];
  t.vehicles = [];
  t.household_assets = [];
  const car = (owner, make, model, year, fuel, mileage, plate) => {
    const asset_id = t.assets.length + 1;
    t.assets.push({ asset_id, owner_customer_id: owner, brand: make, model, description: `${year} ${make} ${model}` });
    t.vehicles.push({ asset_id, plate_number: plate, make, model, year, fuel_type: fuel, mileage });
    return asset_id;
  };
  const appliance = (owner, brand, model, type, serial) => {
    const asset_id = t.assets.length + 1;
    t.assets.push({ asset_id, owner_customer_id: owner, brand, model, description: type });
    t.household_assets.push({ asset_id, appliance_type: type, serial_number: serial });
    return asset_id;
  };
  const corolla = car(3, 'Toyota', 'Corolla', 2019, 'petrol', 84_000, 'ق ب ج 1234');
  car(3, 'Hyundai', 'Elantra', 2016, 'petrol', 132_000, 'س ط د 5821');
  const cerato = car(4, 'Kia', 'Cerato', 2021, 'petrol', 41_500, 'ر ع م 7310');
  car(4, 'Nissan', 'Sunny', 2014, 'petrol', 176_000, 'ن ه و 2249');
  car(14, 'Chevrolet', 'Aveo', 2018, 'petrol', 97_200, 'ل م ص 6604');
  const mg = car(14, 'MG', 'ZS', 2023, 'petrol', 18_900, 'ك ف ق 9182');
  const tipo = car(15, 'Fiat', 'Tipo', 2020, 'diesel', 63_400, 'ب ت ث 3057');
  car(15, 'Renault', 'Logan', 2017, 'petrol', 121_800, 'ج ح خ 4415');
  const ac = appliance(14, 'LG', 'Dual Inverter 1.5 HP', 'Split AC', 'LG-S4-2208813');
  const fridge = appliance(4, 'Toshiba', 'GR-EF33', 'Refrigerator', 'TSB-RF-5510294');
  appliance(15, 'Zanussi', 'ZWF7240', 'Washing machine', 'ZAN-WM-0731177');

  // Nine more requests, so the job loop has twenty across every status.
  const place = (id) => t.service_requests.find((r) => r.customer_id === id);
  // [customer, service, status, priority, budget, created_at, asset, [[technician, price, status], ...]]
  const more = [
    [3, 6, 'completed', 'normal', 900, '2026-09-02T09:00:00Z', corolla, [[6, 820, 'accepted'], [12, 900, 'rejected']]],
    [4, 7, 'completed', 'urgent', 700, '2026-09-15T08:30:00Z', cerato, [[12, 600, 'accepted'], [6, 650, 'rejected']]],
    [14, 3, 'completed', 'low', 400, '2026-10-05T10:00:00Z', ac, [[5, 350, 'accepted'], [13, 400, 'rejected']]],
    [15, 8, 'completed', 'normal', 500, '2026-10-26T11:15:00Z', tipo, [[12, 400, 'accepted'], [10, 380, 'rejected']]],
    [4, 4, 'completed', 'urgent', 650, '2026-11-06T07:50:00Z', fridge, [[5, 520, 'accepted'], [13, 600, 'rejected']]],
    [15, 5, 'cancelled', 'low', 500, '2026-11-24T18:00:00Z', null, [[5, 450, 'rejected'], [13, 500, 'rejected']]],
    [3, 8, 'open', 'normal', 500, '2026-12-11T09:40:00Z', null, [[12, 450, 'pending'], [10, 420, 'pending'], [6, 480, 'pending']]],
    [14, 6, 'assigned', 'normal', 900, '2026-12-07T13:00:00Z', mg, [[6, 780, 'accepted'], [10, 750, 'rejected']]],
    [4, 1, 'in_progress', 'urgent', 900, '2026-12-05T08:10:00Z', null, [[5, 700, 'accepted'], [13, 760, 'rejected']]],
  ];
  const CHAIN = {
    open: ['open'], assigned: ['open', 'assigned'], in_progress: ['open', 'assigned', 'in_progress'],
    completed: ['open', 'assigned', 'in_progress', 'completed'], cancelled: ['open', 'cancelled'],
  };
  const done = [];
  for (const [customer_id, service_id, status, priority_level, budget, created_at, asset_id, offers] of more) {
    const p = place(customer_id);
    const service_request_id = next(t.service_requests, 'service_request_id');
    t.service_requests.push({
      service_request_id, customer_id, asset_id, service_id, slot_id: null, status, request_type: 'posted', priority_level,
      location_governorate: p.location_governorate, location_district: p.location_district, location_city: p.location_city,
      location_street: p.location_street, budget, created_at,
    });
    for (const [technician_id, proposed_price, bidStatus] of offers) {
      t.bids.push({ bid_id: next(t.bids, 'bid_id'), request_id: service_request_id, technician_id, estimated_minutes: 90, status: bidStatus, bid_type: 'fixed', proposed_price });
    }
    const won = offers.find((o) => o[2] === 'accepted');
    // open by the customer, assigned when they accept, then the technician's moves; a day apart
    CHAIN[status].forEach((s, i) => {
      const actor = s === 'open' || s === 'assigned' || s === 'cancelled' ? customer_id : won[0];
      t.request_events.push({ event_id: next(t.request_events, 'event_id'), request_id: service_request_id, status: s, happened_at: plusHours(created_at, i * 24), actor_user_id: actor });
    });
    if (won) {
      const paid = plusHours(created_at, 25);
      t.payments.push({
        payment_id: next(t.payments, 'payment_id'), order_id: null, service_request_id, payer_user_id: customer_id,
        payee_technician_id: won[0], payee_company_id: null, amount: won[1], method: 'card',
        status: status === 'completed' ? 'released' : 'held', created_at: paid,
      });
    }
    if (status === 'completed') {
      t.invoices.push({ invoice_id: next(t.invoices, 'invoice_id'), request_id: service_request_id, technician_id: won[0], amount: won[1], status: 'paid', submitted_at: plusHours(created_at, 71) });
      done.push({ service_request_id, customer_id, technician_id: won[0], service_id, finished: plusHours(created_at, 72) });
    }
  }

  // Thirteen more reviews: the new jobs' technicians, three services, three customers rated by their
  // technician, a part and a company, so all five subjects of report §5 (D-004) appear.
  const review = (reviewer_id, rating, comment, review_date, subject, context = {}) => t.reviews.push({
    review_id: next(t.reviews, 'review_id'), reviewer_id, rating, comment, review_date,
    customer_id: null, technician_id: null, company_id: null, part_id: null, service_id: null,
    service_request_id: null, order_id: null, ...subject, ...context,
  });
  const [brakes, electrics, cleaning, diagnostics, fridgeJob] = done;
  const day = (job, h = 4) => plusHours(job.finished, h);
  review(3, 5, 'Youssef changed the pads and discs in under two hours. The car stops straight now.', day(brakes), { technician_id: 6 }, { service_request_id: brakes.service_request_id });
  review(4, 4, 'The wiring fault is gone. It took a second look, but Mostafa did not charge for it.', day(electrics), { technician_id: 12 }, { service_request_id: electrics.service_request_id });
  review(14, 5, 'The AC blows cold again and he cleaned up after himself.', day(cleaning), { technician_id: 5 }, { service_request_id: cleaning.service_request_id });
  review(15, 4, 'Clear diagnosis with a printout of the fault codes.', day(diagnostics), { technician_id: 12 }, { service_request_id: diagnostics.service_request_id });
  review(4, 5, 'Fridge fixed the same morning I asked. Ahmed brought the right thermostat.', day(fridgeJob), { technician_id: 5 }, { service_request_id: fridgeJob.service_request_id });
  review(3, 4, 'A fair price for a brake service, and the booking was easy.', day(brakes, 6), { service_id: brakes.service_id }, { service_request_id: brakes.service_request_id });
  review(14, 5, 'Worth doing before the summer. Quick and cheap.', day(cleaning, 6), { service_id: cleaning.service_id }, { service_request_id: cleaning.service_request_id });
  review(4, 3, 'The repair worked but the estimated time on the listing was too short.', day(fridgeJob, 6), { service_id: fridgeJob.service_id }, { service_request_id: fridgeJob.service_request_id });
  review(6, 5, 'Mariam had the car ready and the keys with the doorman. Easy job.', day(brakes, 8), { customer_id: 3 }, { service_request_id: brakes.service_request_id });
  review(12, 4, 'Omar explained the problem well. Paid on time.', day(electrics, 8), { customer_id: 4 }, { service_request_id: electrics.service_request_id });
  review(5, 5, 'Laila was home on time and the unit was easy to reach.', day(cleaning, 8), { customer_id: 14 }, { service_request_id: cleaning.service_request_id });
  review(15, 4, 'Genuine Bosch wipers, quiet and streak-free.', '2026-09-20T10:00:00Z', { part_id: 8 }, { order_id: 7 });
  review(12, 5, 'Delta always has the timing kits I need in stock.', '2026-08-05T15:00:00Z', { company_id: 7 }, { order_id: 3 });
  return t;
}
