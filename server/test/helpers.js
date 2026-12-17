// Shared setup for the API suites.
//
// NODE_ENV is set before the application is imported, so `config/env.js` picks
// PGDATABASE_TEST. The import is dynamic for that reason: a static import would
// be hoisted and read the environment first.

process.env.NODE_ENV = 'test';
// Tests hash passwords too, and 12 rounds per sign-up is a slow suite.
process.env.BCRYPT_ROUNDS = '10';

import bcrypt from 'bcryptjs';
import request from 'supertest';

const { pool } = await import('../src/db/pool.js');
const { createApp } = await import('../src/app.js');

export { pool };
export const app = createApp();

let counter = 0;

/** Unique per process, and each file is its own process under `node --test`. */
function nextId() {
  counter += 1;
  return `${Date.now()}${counter}`;
}

export function uniqueEmail(prefix = 'user') {
  return `${prefix}.${nextId()}@example.com`;
}

export function uniquePhone() {
  return `2010${nextId()}`.slice(0, 20);
}

/** Empty every account table between tests. Cascades to subtypes. */
export async function resetDatabase() {
  await pool.query('TRUNCATE users RESTART IDENTITY CASCADE');
}

export async function closeDatabase() {
  await pool.end();
}

/** A customer sign-up body that passes validation, with any field overridden. */
export function customerPayload(overrides = {}) {
  return {
    user_type: 'customer',
    first_name: 'Nour',
    last_name: 'Hassan',
    email: uniqueEmail('customer'),
    phone_number: uniquePhone(),
    password: 'correct-horse-1',
    address_governorate: 'Cairo',
    address_city: 'Nasr City',
    ...overrides,
  };
}

export function companyPayload(overrides = {}) {
  return {
    user_type: 'company',
    first_name: 'Karim',
    last_name: 'Fahmy',
    email: uniqueEmail('company'),
    phone_number: uniquePhone(),
    password: 'correct-horse-1',
    company_name: `Nile Workshop ${nextId()}`,
    company_type: 'both',
    registration_number: `REG-${nextId()}`,
    tax_number: `TAX-${nextId()}`,
    owner_first_name: 'Karim',
    owner_last_name: 'Fahmy',
    ...overrides,
  };
}

export function technicianPayload(overrides = {}) {
  return {
    user_type: 'technician',
    first_name: 'Tarek',
    last_name: 'Saleh',
    email: uniqueEmail('technician'),
    phone_number: uniquePhone(),
    password: 'correct-horse-1',
    years_of_experience: 6,
    skills: ['Electrical', 'electrical', 'Plumbing'],
    qualifications: ['Grade A licence'],
    ...overrides,
  };
}

/** Sign an account up through the real endpoint; returns `{ token, user, payload }`. */
export async function signUpAccount(payload) {
  const response = await request(app).post('/auth/register').send(payload).expect(201);
  return { token: response.body.token, user: response.body.user, payload };
}

export const signUpCustomer = (overrides) => signUpAccount(customerPayload(overrides));
export const signUpTechnician = (overrides) => signUpAccount(technicianPayload(overrides));
export const signUpCompany = (overrides) => signUpAccount(companyPayload(overrides));

/** The Authorization header for a token from any sign-up/login helper. */
export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

/** A unique-ish label for catalog rows that must not collide between tests. */
export function uniqueName(prefix = 'row') {
  return `${prefix} ${nextId()}`;
}

/** Insert a category + service (catalog rows survive the users truncate). */
export async function makeService(overrides = {}) {
  const categoryName = overrides.category ?? uniqueName('Category');
  const { rows: cats } = await pool.query(
    `INSERT INTO categories (name, default_duration_minutes)
     VALUES ($1, 60)
     ON CONFLICT (name) DO NOTHING
     RETURNING category_id, name`,
    [categoryName],
  );
  let category = cats[0];
  if (!category) {
    const found = await pool.query('SELECT category_id, name FROM categories WHERE name = $1', [
      categoryName,
    ]);
    category = found.rows[0];
  }
  const { rows } = await pool.query(
    `INSERT INTO services (category_id, name, base_price, estimated_duration_minutes)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [
      category.category_id,
      overrides.name ?? uniqueName('Service'),
      overrides.base_price ?? 500,
      overrides.estimated_duration_minutes ?? 60,
    ],
  );
  return { category, service: rows[0] };
}

/** Insert an availability slot `daysAhead` from now (default: in two days). */
export async function makeSlot(technicianId, { daysAhead = 2, isBlocked = false } = {}) {
  const start = new Date(Date.now() + daysAhead * 86_400_000);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  const { rows } = await pool.query(
    `INSERT INTO technician_slots (technician_id, start_time, end_time, is_blocked)
     VALUES ($1, $2, $3, $4) RETURNING *`,
    [technicianId, start.toISOString(), end.toISOString(), isBlocked],
  );
  return rows[0];
}

/** Insert a bid row directly (bidding itself is the technician PR's endpoint). */
export async function makeBid(requestId, technicianId, overrides = {}) {
  const { rows } = await pool.query(
    `INSERT INTO bids (request_id, technician_id, estimated_minutes, bid_type, proposed_price, status)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [
      requestId,
      technicianId,
      overrides.estimated_minutes ?? 60,
      overrides.bid_type ?? 'fixed',
      overrides.proposed_price ?? 700,
      overrides.status ?? 'pending',
    ],
  );
  return rows[0];
}

/** A staff account made the way the demo seed makes the first admin (`sp_create_admin`); returns its token. */
export async function signInStaff() {
  const email = uniqueEmail('staff');
  await pool.query('SELECT sp_create_admin($1, $2, $3, $4, $5, $6, NULL)', [
    email, uniquePhone(), await bcrypt.hash('correct-horse-1', 10), 'Salma', 'Admin', 'morning',
  ]);
  const res = await request(app).post('/auth/login').send({ email, password: 'correct-horse-1' }).expect(200);
  return res.body.token;
}
