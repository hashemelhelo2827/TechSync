// `npm run db:seed [-- --db=name]`
//
// Runs db/seed/*.sql in filename order. Seed is not a migration (PLAN.md §9
// rule 6): it is reference data followed by demo data, and `db:reset` is the way
// to replay it from an empty schema.

import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEED_DIR, config, connect, fail, log, runFile } from './_shared.js';

export async function seed(database = config.database) {
  if (!existsSync(SEED_DIR)) {
    log('seed', 'no db/seed/ directory yet, nothing to load');
    return { files: 0 };
  }

  const files = (await readdir(SEED_DIR)).filter((name) => name.endsWith('.sql')).sort();
  if (files.length === 0) {
    log('seed', 'no seed files yet, nothing to load');
    return { files: 0 };
  }

  const client = await connect(database);
  try {
    for (const filename of files) {
      await client.query('BEGIN');
      try {
        await runFile(client, path.join(SEED_DIR, filename));
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        error.message = `${filename}: ${error.message}`;
        throw error;
      }
      log('seed', `load    ${filename}`);
    }
    return { files: files.length };
  } finally {
    await client.end();
  }
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const flag = process.argv.find((arg) => arg.startsWith('--db='));
  const database = flag ? flag.slice('--db='.length) : config.database;
  log('seed', `database ${database}`);
  seed(database).catch((error) => fail('seed', error));
}
