// `npm run db:migrate [-- --db=name]`
//
// Applies db/migrations/*.sql in filename order, each in its own transaction,
// and records what it applied in `<meta>.schema_migrations` so a second run is a
// no-op. Exporting `migrate` lets db:reset and db:test reuse the same path.

import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  META_SCHEMA,
  MIGRATIONS_DIR,
  config,
  connect,
  fail,
  log,
  quoteIdent,
  runFile,
} from './_shared.js';

export async function migrate(database = config.database) {
  const client = await connect(database);
  try {
    await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(META_SCHEMA)}`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS ${quoteIdent(META_SCHEMA)}.schema_migrations (
        filename   text        PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    const files = (await readdir(MIGRATIONS_DIR))
      .filter((name) => name.endsWith('.sql'))
      .sort();

    const { rows } = await client.query(
      `SELECT filename FROM ${quoteIdent(META_SCHEMA)}.schema_migrations`,
    );
    const applied = new Set(rows.map((row) => row.filename));

    let count = 0;
    for (const filename of files) {
      if (applied.has(filename)) {
        log('migrate', `skip    ${filename}`);
        continue;
      }
      await client.query('BEGIN');
      try {
        await runFile(client, path.join(MIGRATIONS_DIR, filename));
        await client.query(
          `INSERT INTO ${quoteIdent(META_SCHEMA)}.schema_migrations (filename) VALUES ($1)`,
          [filename],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        error.message = `${filename}: ${error.message}`;
        throw error;
      }
      log('migrate', `apply   ${filename}`);
      count += 1;
    }

    log('migrate', `${count} applied, ${files.length - count} already there`);
    return { applied: count, total: files.length };
  } finally {
    await client.end();
  }
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedDirectly) {
  const flag = process.argv.find((arg) => arg.startsWith('--db='));
  const database = flag ? flag.slice('--db='.length) : config.database;
  log('migrate', `database ${database}`);
  migrate(database).catch((error) => fail('migrate', error));
}
