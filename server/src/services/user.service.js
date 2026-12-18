// Reading an account.
//
// One query loads the `users` row and whichever subtype row belongs to it
// (report §3.12 rows 1-5). `toPublicUser` turns that into the `User` shape of
// docs/api/CONTRACT.md: every `users` column except `hashed_password`, plus the
// fields of the account type the client needs to route and label the person.

import { pool } from '../db/pool.js';

const SELECT_USER = `
  SELECT u.*,
         s.role,
         s.privilege,
         s.department_shift,
         c.company_name,
         c.company_type,
         t.company_id,
         t.pending_company_id,
         cu.preferred_language
  FROM users u
  LEFT JOIN staff s       ON s.user_id = u.user_id
  LEFT JOIN companies c   ON c.user_id = u.user_id
  LEFT JOIN technicians t ON t.user_id = u.user_id
  LEFT JOIN customers cu  ON cu.user_id = u.user_id
`;

/** The raw row, hash included. Only the auth service may call this. */
export async function loadUserRow(userId, db = pool) {
  const { rows } = await db.query(`${SELECT_USER} WHERE u.user_id = $1`, [userId]);
  return rows[0] ?? null;
}

export async function loadUserRowByEmail(email, db = pool) {
  const { rows } = await db.query(`${SELECT_USER} WHERE lower(u.email) = lower($1)`, [email]);
  return rows[0] ?? null;
}

/** Every account's raw row, oldest first (the staff lists, D-096); callers pass each through `toPublicUser`. */
export async function loadAllUserRows(db = pool) {
  const { rows } = await db.query(`${SELECT_USER} ORDER BY u.user_id`);
  return rows;
}

export async function loadUser(userId, db = pool) {
  return toPublicUser(await loadUserRow(userId, db));
}

/** Strip the hash, then add the fields that belong to this account type. */
export function toPublicUser(row) {
  if (!row) return null;

  const user = {
    user_id: row.user_id,
    user_type: row.user_type,
    email: row.email,
    phone_number: row.phone_number,
    first_name: row.first_name,
    last_name: row.last_name,
    address_governorate: row.address_governorate,
    address_district: row.address_district,
    address_city: row.address_city,
    address_street: row.address_street,
    bio: row.bio,
    is_verified: row.is_verified,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };

  if (row.user_type === 'staff') {
    user.role = row.role;
    user.privilege = row.privilege;
    user.department_shift = row.department_shift;
  }

  if (row.user_type === 'company') {
    user.company_name = row.company_name;
    user.company_type = row.company_type;
  }

  if (row.user_type === 'technician') {
    user.company_id = row.company_id;
    user.pending_company_id = row.pending_company_id;
  }

  if (row.user_type === 'customer') {
    user.preferred_language = row.preferred_language;
  }

  return user;
}
