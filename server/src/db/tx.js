// Transaction boundary. A service that touches more than one table wraps its
// work in `withTransaction`, so either every row lands or none does.
//
// This is the JavaScript stand-in for a stored procedure: `register` and
// `changePassword` move into `sp_register_user` and `sp_change_password` when
// migration `017_procedures.sql` lands, because a migration is never edited once
// it has run on main (PLAN.md §9 rule 5) and 017 must arrive complete.

import { pool } from './pool.js';

export async function withTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // The connection is already unusable; the original error is the useful one.
    }
    throw error;
  } finally {
    client.release();
  }
}
