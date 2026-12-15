// Environment loading and validation.
//
// One `.env` at the repository root serves the server and the db/scripts runners
// (`.env.example` documents every key). Validation happens once, at import time,
// so a missing database password fails on `npm run dev` with a sentence that says
// what to fix, not halfway through a request.

import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),

  PGHOST: z.string().min(1).default('localhost'),
  PGPORT: z.coerce.number().int().positive().default(5432),
  PGUSER: z.string().min(1),
  PGPASSWORD: z.string().min(1),
  PGDATABASE: z.string().min(1),
  PGDATABASE_TEST: z.string().min(1).optional(),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters.'),
  JWT_EXPIRES_IN: z.string().min(1).default('7d'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(15).default(12),

  // Comma-separated browser origins allowed by CORS (Step 4, D-088). Optional:
  // unset means only the Vite dev client.
  CLIENT_ORIGIN: z.string().optional(),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const lines = parsed.error.issues.map(
    (issue) => `  ${issue.path.join('.') || '(env)'}: ${issue.message}`,
  );
  console.error('[env] The environment is not usable:\n' + lines.join('\n'));
  console.error('[env] Copy .env.example to .env at the repository root and fill it in.');
  throw new Error('Invalid environment');
}

export const env = parsed.data;

/** The CORS allowlist: trimmed `CLIENT_ORIGIN` entries, or the dev client alone. */
export const clientOrigins = (env.CLIENT_ORIGIN ?? '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);
if (clientOrigins.length === 0) clientOrigins.push('http://localhost:5173');

if (env.NODE_ENV === 'test' && !env.PGDATABASE_TEST) {
  throw new Error('[env] NODE_ENV=test needs PGDATABASE_TEST; the suite drops that schema.');
}

/** The database this process talks to. Tests never touch the development one. */
export const databaseName =
  env.NODE_ENV === 'test' ? env.PGDATABASE_TEST : env.PGDATABASE;
