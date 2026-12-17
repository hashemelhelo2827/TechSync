// `npm run db:seed [-- --db=name]`
//
// Two phases (D-087; PLAN.md §9 rule 6 — seed is not a migration, and
// `db:reset` replays it from an empty schema):
//   1. every `db/seed/*.sql` in filename order (reference data first);
//   2. `db/seed/demo.mjs` if it exists — Youssef's demo seed, dynamic-imported
//      and called as `export default async function seed(client)`. It runs
//      inside one transaction owned here, reads `DEMO_PASSWORD` from the
//      environment and hashes it at seed time, so no plaintext password is
//      ever in the repository. The runner refuses to start phase 2 without
//      `DEMO_PASSWORD` set, rather than seeding accounts nobody can sign into.

import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SEED_DIR, config, connect, fail, log, runFile } from './_shared.js';

export async function seed(database = config.database) {
  const sqlFiles = existsSync(SEED_DIR)
    ? (await readdir(SEED_DIR)).filter((name) => name.endsWith('.sql')).sort()
    : [];
  const demoFile = path.join(SEED_DIR, 'demo.mjs');
  const hasDemo = existsSync(demoFile);

  if (sqlFiles.length === 0 && !hasDemo) {
    log('seed', 'no db/seed/ files yet, nothing to load');
    return { files: 0, demo: false };
  }

  if (hasDemo && !process.env.DEMO_PASSWORD) {
    throw new Error(
      'db/seed/demo.mjs exists but DEMO_PASSWORD is not set in .env. ' +
        'The demo seed hashes it at seed time; set it (see .env.example) and re-run.',
    );
  }

  const client = await connect(database);
  try {
    for (const filename of sqlFiles) {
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

    if (hasDemo) {
      const demo = await import(pathToFileURL(demoFile).href);
      if (typeof demo.default !== 'function') {
        throw new Error('db/seed/demo.mjs must default-export async function seed(client).');
      }
      await client.query('BEGIN');
      try {
        await demo.default(client);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        error.message = `demo.mjs: ${error.message}`;
        throw error;
      }
      log('seed', 'load    demo.mjs');
    }

    return { files: sqlFiles.length, demo: hasDemo };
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
