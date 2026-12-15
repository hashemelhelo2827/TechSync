// `npm run db:test`
//
// The database side of `npm test` (PLAN.md §10.3): rebuild PGDATABASE_TEST from
// the migrations, then run every db/tests/*.test.sql file inside a transaction
// that is rolled back, so a suite can insert rows without leaving them behind.
//
// Each file asserts with `DO $$ ... RAISE EXCEPTION ... $$`, so it runs the same
// way under this runner and under
//   psql -v ON_ERROR_STOP=1 -d techsync_test -f db/tests/<file>.sql

import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { TESTS_DIR, config, connect, fail, log, resetSchema, runFile } from './_shared.js';
import { migrate } from './migrate.js';

if (!config.testDatabase) {
  console.error('[db] Set PGDATABASE_TEST in .env before running the database suite.');
  process.exit(1);
}
if (config.testDatabase === config.database) {
  console.error('[db] PGDATABASE_TEST must differ from PGDATABASE; the suite drops its schema.');
  process.exit(1);
}

const database = config.testDatabase;

const setup = await connect(database);
try {
  await resetSchema(setup);
  log('test', `rebuilt ${database}`);
} catch (error) {
  fail('test', error);
} finally {
  await setup.end();
}

if (!process.exitCode) {
  await migrate(database).catch((error) => fail('test', error));
}

if (process.exitCode) process.exit(1);

if (!existsSync(TESTS_DIR)) {
  log('test', 'no db/tests/ directory yet');
  process.exit(0);
}

const files = (await readdir(TESTS_DIR)).filter((name) => name.endsWith('.test.sql')).sort();
if (files.length === 0) {
  log('test', 'no *.test.sql files yet');
  process.exit(0);
}

const client = await connect(database);
let passed = 0;
const failures = [];

try {
  for (const filename of files) {
    await client.query('BEGIN');
    try {
      await runFile(client, path.join(TESTS_DIR, filename));
      log('test', `pass    ${filename}`);
      passed += 1;
    } catch (error) {
      failures.push({ filename, error });
      log('test', `FAIL    ${filename}`);
    } finally {
      await client.query('ROLLBACK');
    }
  }
} finally {
  await client.end();
}

for (const { filename, error } of failures) {
  console.error(`\n${filename}\n  ${error.message}`);
  if (error.detail) console.error(`  ${error.detail}`);
  if (error.hint) console.error(`  ${error.hint}`);
}

log('test', `${passed} passed, ${failures.length} failed, ${files.length} files`);
process.exit(failures.length === 0 ? 0 : 1);
