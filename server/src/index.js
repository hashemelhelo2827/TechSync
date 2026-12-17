// Start the API. The pool is pinged first so a wrong password or a database that
// was never created is reported once, at startup, instead of on the first request.

import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './db/pool.js';

try {
  await pool.query('SELECT 1');
} catch (error) {
  console.error('[api] cannot reach PostgreSQL.');
  console.error(`[api] ${error.message}`);
  console.error('[api] Check .env (PGUSER, PGPASSWORD, PGDATABASE) and run "npm run db:migrate".');
  process.exit(1);
}

const server = createApp().listen(env.PORT, () => {
  console.log(`[api] TechSync listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
});

async function shutdown(signal) {
  console.log(`[api] ${signal} received, closing.`);
  server.close();
  await pool.end();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
