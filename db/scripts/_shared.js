// Shared plumbing for the db/scripts runners.
//
// Every runner loads the repository-root `.env` (never committed), connects with
// node-postgres, and prints one line per step so `npm run db:reset` can be read
// back from a terminal.

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const MIGRATIONS_DIR = path.join(ROOT, 'db', 'migrations');
export const SEED_DIR = path.join(ROOT, 'db', 'seed');
export const TESTS_DIR = path.join(ROOT, 'db', 'tests');

/** Where the runner keeps its own bookkeeping. Deliberately outside `public`, so
 *  `public` holds exactly the 40 relations of the report and nothing else. */
export const META_SCHEMA = 'techsync_meta';

const ENV_FILE = path.join(ROOT, '.env');
if (existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
} else if (!process.env.DATABASE_URL) {
  console.error('[db] Missing .env at the repository root (and DATABASE_URL is not set).');
  console.error('[db] Copy .env.example to .env and fill in PGPASSWORD.');
  process.exit(1);
}

export const config = {
  databaseUrl: process.env.DATABASE_URL,
  ssl: process.env.PGSSL,
  host: process.env.PGHOST ?? 'localhost',
  port: Number(process.env.PGPORT ?? 5432),
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  database: process.env.PGDATABASE,
  testDatabase: process.env.PGDATABASE_TEST,
};

if (!config.databaseUrl) {
  for (const key of ['user', 'password', 'database']) {
    if (!config[key]) {
      console.error(`[db] .env is missing PG${key.toUpperCase()}. See .env.example.`);
      process.exit(1);
    }
  }
}

/** Connect to one database. `database` defaults to the development database. */
export async function connect(database = config.database) {
  const useUrl = Boolean(config.databaseUrl) && database === config.database;
  const isLocal = useUrl
    ? /@(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\//.test(config.databaseUrl)
    : ['localhost', '127.0.0.1', '::1'].includes(config.host);
  const ssl = config.ssl === 'false'
    ? false
    : config.ssl === 'true' || config.ssl === 'require' || (useUrl && !isLocal)
      ? { rejectUnauthorized: false }
      : undefined;
  const client = new pg.Client(
    useUrl
      ? { connectionString: config.databaseUrl, ssl }
      : {
          host: config.host,
          port: config.port,
          user: config.user,
          password: config.password,
          database,
          ssl,
        },
  );
  await client.connect();
  return client;
}

/** Run a whole .sql file. node-postgres uses the simple query protocol here, so
 *  a file may hold many statements, or one DO block. */
export async function runFile(client, file) {
  const sql = await readFile(file, 'utf8');
  await client.query(sql);
}

/** Create the database if it is not there yet.
 *  `CREATE DATABASE` needs CREATEDB, which the application role normally lacks,
 *  so a refusal is reported with the exact statement a superuser should run. */
export async function ensureDatabase(name) {
  const admin = await connect('postgres');
  try {
    const { rowCount } = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    );
    if (rowCount > 0) return { name, created: false };

    try {
      await admin.query(`CREATE DATABASE ${quoteIdent(name)} OWNER ${quoteIdent(config.user)}`);
      return { name, created: true };
    } catch (error) {
      if (error.code === '42501') {
        throw new Error(
          `The role "${config.user}" may not create databases.\n` +
            `Ask a superuser to run:\n\n` +
            `  CREATE DATABASE ${quoteIdent(name)} OWNER ${quoteIdent(config.user)};\n`,
        );
      }
      throw error;
    }
  } finally {
    await admin.end();
  }
}

/** Drop everything in `public` and recreate it. Used by `db:reset` and by the
 *  test runner, never by `db:migrate`. */
export async function resetSchema(client) {
  await client.query('DROP SCHEMA IF EXISTS public CASCADE');
  await client.query('CREATE SCHEMA public');
  await client.query(`DROP SCHEMA IF EXISTS ${quoteIdent(META_SCHEMA)} CASCADE`);
}

/** PostgreSQL identifiers cannot be parameterised, so the few places that take
 *  one from configuration quote it here. */
export function quoteIdent(identifier) {
  return `"${String(identifier).replaceAll('"', '""')}"`;
}

export function log(step, message) {
  console.log(`[db] ${step.padEnd(8)} ${message}`);
}

export function fail(step, error) {
  console.error(`[db] ${step.padEnd(8)} FAILED`);
  console.error(`[db] ${error.message}`);
  if (error.position) console.error(`[db] at character ${error.position}`);
  if (error.detail) console.error(`[db] ${error.detail}`);
  process.exitCode = 1;
}
