// Accounts: sign up, sign in, edit details, change the password.
//
// `register` and `changePassword` run through `sp_register_user` and
// `sp_change_password` (PLAN.md §3.2 rows 1-2, migration 017), inside
// `withTransaction` so the password hashing done here and the procedure's
// inserts are one unit of work. The customer asking to change the password is
// still verified here, so the field-named 422s stay exact.

import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { withTransaction } from '../db/tx.js';
import { pool } from '../db/pool.js';
import { forbidden, unprocessable, unauthorized } from '../utils/errors.js';
import { signToken } from '../utils/jwt.js';
import { loadUser, loadUserRow, loadUserRowByEmail, toPublicUser } from './user.service.js';

const BAD_CREDENTIALS = "That email and password don't match an account.";

// ---------------------------------------------------------------- register

export async function register(input) {
  const hashedPassword = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  const user = await withTransaction(async (client) => {
    // D-031: the company the technician named is a request, not a link, and an
    // unknown name is a field error — so it is resolved here, before the
    // procedure writes anything. The company accepts it later through
    // POST /companies/me/technicians.
    let pendingCompanyId = null;
    if (input.user_type === 'technician' && input.pending_company_name) {
      pendingCompanyId = await findCompanyTakingTechnicians(client, input.pending_company_name);
    }

    const { rows } = await client.query(
      `SELECT sp_register_user(
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
         $12, $13, $14, $15, $16,
         $17, $18, $19, $20, $21, $22, $23, $24) AS user_id`,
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
        input.preferred_language ?? null,
        input.years_of_experience ?? null,
        input.skills ?? [],
        input.qualifications ?? [],
        pendingCompanyId,
        input.company_name ?? null,
        input.company_type ?? null,
        input.registration_number ?? null,
        input.tax_number ?? null,
        input.website ?? null,
        input.business_category ?? null,
        input.owner_first_name ?? null,
        input.owner_last_name ?? null,
      ],
    );

    const newId = rows[0].user_id;
    if (pendingCompanyId != null) {
      const techName = `${input.first_name} ${input.last_name}`.trim() || 'A technician';
      await client.query(
        `INSERT INTO notifications (user_id, kind, payload)
         VALUES ($1, 'technician_join_requested', $2::jsonb)`,
        [pendingCompanyId, JSON.stringify({ technician_id: newId, technician_name: techName })],
      );
    }

    return loadUser(newId, client);
  });

  return { token: signToken(user.user_id), user };
}

async function findCompanyTakingTechnicians(client, name) {
  const { rows } = await client.query(
    `SELECT c.user_id
     FROM companies c
     JOIN users u ON u.user_id = c.user_id
     WHERE u.is_active
       AND lower(c.company_name) = lower($1)
       AND c.company_type IN ('technician_only', 'both')`,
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
    throw forbidden('Company accounts change their details on the company profile.');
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
    throw unprocessable('The password was not changed.', {
      current_password: "That isn't your current password.",
    });
  }

  const same = await bcrypt.compare(newPassword, row.hashed_password);
  if (same) {
    throw unprocessable('The password was not changed.', {
      new_password: 'Choose a password you are not using now.',
    });
  }

  const hashedPassword = await bcrypt.hash(newPassword, env.BCRYPT_ROUNDS);
  await pool.query('SELECT sp_change_password($1, $2)', [userId, hashedPassword]);
}
