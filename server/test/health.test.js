// The first thing to check when a demo will not start (see the runbook in
// docs/backend/ARCHITECTURE.md).

import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import request from 'supertest';
import { app, closeDatabase } from './helpers.js';

test('GET /health reports the API and its database', async () => {
  const response = await request(app).get('/health').expect(200);

  assert.equal(response.body.status, 'ok');
  assert.equal(response.body.database, 'up');
});

test('an unknown path answers 404 in the agreed error shape', async () => {
  const response = await request(app).get('/does-not-exist').expect(404);

  assert.equal(typeof response.body.error.message, 'string');
  assert.ok(response.body.error.message.length > 0);
});

after(closeDatabase);
