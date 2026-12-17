// The Express application, built but not started, so tests can hand it to
// supertest without opening a port.

import cors from 'cors';
import express from 'express';
import { clientOrigins } from './config/env.js';
import { query } from './db/pool.js';
import { errorHandler } from './middleware/errors.js';
import { notFoundHandler } from './middleware/not-found.js';
import { apiRouter } from './routes/index.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');

  // CORS (D-088): the Vite client on another origin. The JWT travels in the
  // Authorization header, so credentials stay off. A request with no Origin
  // (curl, supertest, the health check) is not a browser request and passes;
  // a foreign browser origin gets no allow header and the browser blocks it.
  app.use(
    cors({
      origin(origin, callback) {
        callback(null, !origin || clientOrigins.includes(origin));
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    }),
  );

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
