// Accounts: sign up, sign in, edit details, change the password.
//
// `register` and `changePassword` are the two operations that belong to a stored
// procedure (PLAN.md §3.2 rows 1-2). Until `017_procedures.sql` exists they run
// here inside `withTransaction`; that is a temporary home, not a design choice
// (see the note in db/tx.js).

import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { withTransaction } from '../db/tx.js';
import { pool } from '../db/pool.js';
import { forbidden, unprocessable, unauthorized } from '../utils/errors.js';
import { signToken } from '../utils/jwt.js';
import { loadUser, loadUserRow, loadUserRowByEmail, toPublicUser } from './user.service.js';

const BAD_CREDENTIALS = 'That email and password do not match an account.';

// ---------------------------------------------------------------- register

export async function register(input) {
  const hashedPassword = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  const user = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `INSERT INTO users
         (user_type, email, phone_number, hashed_password, first_name, last_name,
          address_governorate, address_district, address_city, address_street, bio)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING user_id`,
      [
        input.user_type,
        input.email,
        input.phone_number,
        hashedPassword,
        input.first_name,
        input.last_name,
        input.address_governorate ?? null,
        input.address_district ?? null,
        input.address_city ?? null,
        input.address_street ?? null,
        input.bio ?? null,
      ],
    );

    const userId = rows[0].user_id;

    if (input.user_type === 'customer') {
      await client.query(
        'INSERT INTO customers (user_id, preferred_language) VALUES ($1, $2)',
        [userId, input.preferred_language ?? 'en'],
      );
    }

    if (input.user_type === 'company') {
      await client.query(
        `INSERT INTO companies
           (user_id, company_name, registration_number, tax_number, website,
            business_category, company_type, owner_first_name, owner_last_name)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          userId,
          input.company_name,
          input.registration_number,
          input.tax_number,
          input.website ?? null,
          input.business_category ?? null,
          input.company_type,
          input.owner_first_name,
          input.owner_last_name,
        ],
      );
    }

    if (input.user_type === 'technician') {
      await client.query(
        'INSERT INTO technicians (user_id, years_of_experience) VALUES ($1, $2)',
        [userId, input.years_of_experience ?? 0],
      );

      if (input.skills?.length) {
        await client.query(
          `INSERT INTO technician_skills (technician_id, skill)
           SELECT $1, value FROM unnest($2::text[]) AS value`,
          [userId, input.skills],
        );
      }

      if (input.qualifications?.length) {
        await client.query(
          `INSERT INTO technician_qualifications (technician_id, qualification)
           SELECT $1, value FROM unnest($2::text[]) AS value`,
          [userId, input.qualifications],
        );
      }

      // D-031: the company the technician named is a request, not a link. The
      // company accepts it through POST /companies/me/technicians.
      if (input.pending_company_name) {
        const companyId = await findCompanyTakingTechnicians(client, input.pending_company_name);
        await client.query(
          'UPDATE technicians SET pending_company_id = $2 WHERE user_id = $1',
          [userId, companyId],
        );
      }
    }

    return loadUser(userId, client);
  });

  return { token: signToken(user.user_id), user };
}

async function findCompanyTakingTechnicians(client, name) {
  const { rows } = await client.query(
    `SELECT user_id
     FROM companies
     WHERE lower(company_name) = lower($1)
       AND company_type IN ('technician_only', 'both')`,
    [name],
  );

  if (rows.length === 0) {
    throw unprocessable('That company cannot be found, or it does not take technicians.', {
      pending_company_name: 'No company with that name takes technicians.',
    });
  }

  return rows[0].user_id;
}

// ------------------------------------------------------------------- login

export async function login({ email, password }) {
  const row = await loadUserRowByEmail(email);
  if (!row) throw unauthorized(BAD_CREDENTIALS);

  const matches = await bcrypt.compare(password, row.hashed_password);
  if (!matches) throw unauthorized(BAD_CREDENTIALS);

  // A disabled account can prove who it is, so the answer is 403, not 401
  // (docs/api/CONTRACT.md, "POST /auth/login").
  if (!row.is_active) {
    throw forbidden('This account is disabled. Contact an administrator.');
  }

  return { token: signToken(row.user_id), user: toPublicUser(row) };
}

// --------------------------------------------------------------- PUT /me

const USER_FIELDS = [
  'first_name',
  'last_name',
  'phone_number',
  'address_governorate',
  'address_district',
  'address_city',
  'address_street',
  'bio',
];

const USER_TEXT_ADDRESS_FIELDS = new Set([
  'address_governorate',
  'address_district',
  'address_city',
  'address_street',
  'bio',
]);

export async function updateMe(account, patch) {
  // A company edits the same `users` columns through PUT /companies/me, so this
  // endpoint refuses it rather than giving two places the same form (D-073).
  if (account.user_type === 'company') {
    throw forbidden('Edit your details on the company profile page.');
  }

  return withTransaction(async (client) => {
    const assignments = [];
    const values = [];

    for (const field of USER_FIELDS) {
      if (!(field in patch)) continue;
      const value = USER_TEXT_ADDRESS_FIELDS.has(field)
        ? (patch[field] === '' ? null : patch[field])
        : patch[field];
      values.push(value);
      assignments.push(`${field} = $${values.length}`);
    }

    if (account.user_type === 'customer' && 'preferred_language' in patch) {
      await client.query(
        'UPDATE customers SET preferred_language = $2 WHERE user_id = $1',
        [account.user_id, patch.preferred_language],
      );
    }

    if (assignments.length > 0) {
      values.push(account.user_id);
      await client.query(
        `UPDATE users SET ${assignments.join(', ')}, updated_at = now()
         WHERE user_id = $${values.length}`,
        values,
      );
    }

    return loadUser(account.user_id, client);
  });
}

// ------------------------------------------------------- PUT /me/password

export async function changePassword(userId, currentPassword, newPassword) {
  const row = await loadUserRow(userId);
  if (!row) throw unauthorized();

  const matches = await bcrypt.compare(currentPassword, row.hashed_password);
  if (!matches) {
    throw unprocessable('That is not your current password.', {
      current_password: 'That is not your current password.',
    });
  }

  const same = await bcrypt.compare(newPassword, row.hashed_password);
  if (same) {
    throw unprocessable('Choose a password you have not used here before.', {
      new_password: 'This is the same as your current password.',
    });
  }

  const hashedPassword = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  await pool.query(
    'UPDATE users SET hashed_password = $2, updated_at = now() WHERE user_id = $1',
    [userId, hashedPassword],
  );
}
