// Transaction boundary. A service that touches more than one table wraps its
// work in `withTransaction`, so either every row lands or none does — including
// the hashing and lookups around a stored-procedure call (migration 017),
// which run on the same client.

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
