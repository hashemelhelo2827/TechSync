// Shared setup for the API suites.
//
// NODE_ENV is set before the application is imported, so `config/env.js` picks
// PGDATABASE_TEST. The import is dynamic for that reason: a static import would
// be hoisted and read the environment first.

process.env.NODE_ENV = 'test';
// Tests hash passwords too, and 12 rounds per sign-up is a slow suite.
process.env.BCRYPT_ROUNDS = '10';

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
