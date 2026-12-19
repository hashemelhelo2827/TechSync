// The one connection pool. Every read goes through it; every write goes through
// withTransaction so a failure leaves no half-written row.

import pg from 'pg';
import { databaseName, env } from '../config/env.js';

// bigint and numeric arrive as strings by default. The API contract (docs/api/
// CONTRACT.md) gives ids and amounts as JSON numbers, so both are parsed here,
// once, instead of at every call site.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));
pg.types.setTypeParser(pg.types.builtins.NUMERIC, (value) => Number(value));

const useConnectionString = Boolean(env.DATABASE_URL) && env.NODE_ENV !== 'test';
const isLocalDb = useConnectionString
  ? /@(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\//.test(env.DATABASE_URL)
  : ['localhost', '127.0.0.1', '::1'].includes(env.PGHOST);
const ssl = env.PGSSL === 'false'
  ? false
  : env.PGSSL === 'true' || env.PGSSL === 'require' || (useConnectionString && !isLocalDb)
    ? { rejectUnauthorized: false }
    : undefined;

export const pool = new pg.Pool(
  useConnectionString
    ? {
        connectionString: env.DATABASE_URL,
        ssl,
        max: 10,
        idleTimeoutMillis: 30_000,
      }
    : {
        host: env.PGHOST,
        port: env.PGPORT,
        user: env.PGUSER,
        password: env.PGPASSWORD,
        database: databaseName,
        ssl,
        max: 10,
        idleTimeoutMillis: 30_000,
      },
);

pool.on('error', (error) => {
  console.error('[db] idle client error:', error.message);
});

export function query(text, params) {
  return pool.query(text, params);
}
