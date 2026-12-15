// The Express application, built but not started, so tests can hand it to
// supertest without opening a port.

import express from 'express';
import { query } from './db/pool.js';
import { errorHandler } from './middleware/errors.js';
import { notFoundHandler } from './middleware/not-found.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Used by the runbook and by the first thing to check when a demo will not
  // start: is the API up, and can it reach PostgreSQL?
  app.get('/health', async (_req, res) => {
    await query('SELECT 1');
    res.status(200).json({ status: 'ok', database: 'up' });
  });

  app.use(apiRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
