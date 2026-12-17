// `npm run db:reset`
//
// Drops and recreates the public schema of the development database, applies
// every migration, then loads the seed. This is the command a demo is rehearsed
// with (PLAN.md §9 rule 6). It refuses to run against the test database.

import { config, connect, fail, log, resetSchema } from './_shared.js';
import { migrate } from './migrate.js';
import { seed } from './seed.js';

if (config.database === config.testDatabase) {
  console.error('[db] PGDATABASE and PGDATABASE_TEST are the same; refusing to drop it.');
  process.exit(1);
}

const client = await connect(config.database);
try {
  await resetSchema(client);
  log('reset', `dropped and recreated public in ${config.database}`);
} catch (error) {
  fail('reset', error);
} finally {
  await client.end();
}

if (!process.exitCode) {
  await migrate(config.database).catch((error) => fail('migrate', error));
}
if (!process.exitCode) {
  await seed(config.database).catch((error) => fail('seed', error));
}
