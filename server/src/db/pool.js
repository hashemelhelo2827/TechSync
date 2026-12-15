// The one connection pool. Every read goes through it; every write goes through
// withTransaction so a failure leaves no half-written row.

import pg from 'pg';
import { databaseName, env } from '../config/env.js';

// bigint and numeric arrive as strings by default. The API contract (docs/api/
// CONTRACT.md) gives ids and amounts as JSON numbers, so both are parsed here,
// once, instead of at every call site.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));

export const pool = new pg.Pool({
  host: env.PGHOST,
  port: env.PGPORT,
  user: env.PGUSER,
  password: env.PGPASSWORD,
  database: databaseName,
  max: 10,
  idleTimeoutMillis: 30_000,
});

pool.on('error', (error) => {
  console.error('[db] idle client error:', error.message);
});

export function query(text, params) {
  return pool.query(text, params);
}
