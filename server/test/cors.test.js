// CORS preflight (D-088): the allowlist comes from CLIENT_ORIGIN, credentials
// stay off (the JWT travels in the Authorization header), and a foreign origin
// gets no allow header.

import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import request from 'supertest';
import { app, closeDatabase } from './helpers.js';

after(closeDatabase);

const preflight = (origin) =>
  request(app)
    .options('/auth/me')
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'GET')
    .set('Access-Control-Request-Headers', 'authorization');

describe('CORS preflight', () => {
  test('answers the dev client origin with an allow header', async () => {
    const response = await preflight('http://localhost:5173').expect(204);

    assert.equal(response.headers['access-control-allow-origin'], 'http://localhost:5173');
    assert.equal(response.headers['access-control-allow-credentials'], undefined);
  });

  test('gives a foreign origin no allow header', async () => {
    const response = await preflight('https://evil.example.com');

    assert.equal(response.headers['access-control-allow-origin'], undefined);
  });
});
