// The database's own description of its tables, keys and foreign keys (the schema diagram's source).
import { createRequire } from 'node:module'

const root = new URL('../../../', import.meta.url)
const pg = createRequire(new URL('package.json', root))('pg')

export async function readCatalog() {
  process.loadEnvFile(new URL('.env', root))
  const env = process.env
  const db = new pg.Pool({ host: env.PGHOST, port: env.PGPORT, user: env.PGUSER, password: env.PGPASSWORD, database: env.PGDATABASE })
  const tables = (await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations' ORDER BY table_name`)).rows.map((r) => r.table_name)
  const cols = (await db.query(`SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position`)).rows
  const pks = (await db.query(`SELECT cl.relname AS t, a.attname AS c FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public' CROSS JOIN LATERAL unnest(k.conkey) AS u(col)
    JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.col WHERE k.contype = 'p'`)).rows
  const fks = (await db.query(`SELECT k.conname AS name, cl.relname AS t, rcl.relname AS rt, array_agg(a.attname::text ORDER BY u.i) AS cols
    FROM pg_constraint k JOIN pg_class cl ON cl.oid = k.conrelid JOIN pg_class rcl ON rcl.oid = k.confrelid
    JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = 'public'
    CROSS JOIN LATERAL unnest(k.conkey) WITH ORDINALITY AS u(col, i) JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.col
    WHERE k.contype = 'f' GROUP BY k.conname, cl.relname, rcl.relname ORDER BY cl.relname, k.conname`)).rows
  await db.end()
  return { tables, cols, pks, fks }
}
