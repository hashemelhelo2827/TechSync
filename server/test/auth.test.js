// The account endpoints, end to end against PostgreSQL:
// register -> login -> me -> edit -> change password -> logout.
//
// Written as the harness and smoke coverage for the backend lane; the graded
// suite for this lane is Youssef's (PLAN.md §10.3).

import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';
import request from 'supertest';
import {
  app,
  closeDatabase,
  companyPayload,
  customerPayload,
  pool,
  resetDatabase,
  technicianPayload,
  uniqueEmail,
  uniquePhone,
} from './helpers.js';

beforeEach(resetDatabase);
after(closeDatabase);

const signUp = (payload = customerPayload()) => request(app).post('/auth/register').send(payload);

describe('POST /auth/register', () => {
  test('creates a customer, signs them in, and never returns the hash', async () => {
    const payload = customerPayload();
    const response = await signUp(payload).expect(201);

    assert.equal(typeof response.body.token, 'string');
    assert.equal(response.body.user.user_type, 'customer');
    assert.equal(response.body.user.email, payload.email);
    assert.equal(response.body.user.preferred_language, 'en');
    assert.equal(response.body.user.is_active, true);
    assert.equal(response.body.user.is_verified, false);
    assert.equal(response.body.user.hashed_password, undefined);
    assert.equal(typeof response.body.user.user_id, 'number');
  });

  test('stores a technician\'s named company as a request, not as employment', async () => {
    const company = companyPayload({ company_type: 'both' });
    const companyResponse = await signUp(company).expect(201);

    const technician = technicianPayload({ pending_company_name: company.company_name });
    const response = await signUp(technician).expect(201);

    assert.equal(response.body.user.pending_company_id, companyResponse.body.user.user_id);
    assert.equal(response.body.user.company_id, null);
  });

  test('refuses a company that does not take technicians, and leaves no account', async () => {
    const supplier = companyPayload({ company_type: 'supplier_only' });
    await signUp(supplier).expect(201);

    const technician = technicianPayload({ pending_company_name: supplier.company_name });
    const response = await signUp(technician).expect(422);

    assert.equal(typeof response.body.error.fields.pending_company_name, 'string');

    // The whole sign-up is one transaction, so the half-made account is gone.
    const login = await request(app)
      .post('/auth/login')
      .send({ email: technician.email, password: technician.password })
      .expect(401);
    assert.equal(typeof login.body.error.message, 'string');
  });

  test('refuses an unknown company name', async () => {
    const response = await signUp(technicianPayload({ pending_company_name: 'Nowhere Ltd' })).expect(422);
    assert.ok(response.body.error.fields.pending_company_name);
  });

  test('refuses a duplicate email with the field named', async () => {
    const first = customerPayload();
    await signUp(first).expect(201);

    const second = customerPayload({ email: first.email });
    const response = await signUp(second).expect(409);

    assert.ok(response.body.error.fields.email);
    assert.match(response.body.error.message, /email/i);
  });

  test('refuses a duplicate phone number with the field named', async () => {
    const first = customerPayload();
    await signUp(first).expect(201);

    const second = customerPayload({ phone_number: first.phone_number });
    const response = await signUp(second).expect(409);

    assert.ok(response.body.error.fields.phone_number);
  });

  test('refuses a sign-up with missing fields, one message per field', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ user_type: 'customer', email: 'not-an-email' })
      .expect(422);

    assert.ok(response.body.error.fields.first_name);
    assert.ok(response.body.error.fields.email);
    assert.ok(response.body.error.fields.password);
  });

  test('refuses an account type the model does not have', async () => {
    await signUp(customerPayload({ user_type: 'supplier' })).expect(422);
  });

  test('de-duplicates a technician\'s skills case-insensitively', async () => {
    const payload = technicianPayload({ skills: ['Electrical', 'electrical', 'Plumbing'] });
    const response = await signUp(payload).expect(201);

    const stored = await pool.query(
      'SELECT skill FROM technician_skills WHERE technician_id = $1 ORDER BY skill',
      [response.body.user.user_id],
    );
    assert.deepEqual(
      stored.rows.map((row) => row.skill),
      ['Electrical', 'Plumbing'],
    );
  });
});

describe('POST /auth/login', () => {
  test('signs in with the right password', async () => {
    const payload = customerPayload();
    await signUp(payload).expect(201);

    const response = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: payload.password })
      .expect(200);

    assert.equal(typeof response.body.token, 'string');
    assert.equal(response.body.user.email, payload.email);
  });

  test('answers 401 for a wrong password without saying which part was wrong', async () => {
    const payload = customerPayload();
    await signUp(payload).expect(201);

    const response = await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: 'not-the-password' })
      .expect(401);

    assert.equal(response.body.error.message, "That email and password don't match an account.");
    assert.equal(response.body.error.fields, undefined);
  });

  test('answers 401 for an email that is not registered', async () => {
    await request(app)
      .post('/auth/login')
      .send({ email: uniqueEmail('ghost'), password: 'correct-horse-1' })
      .expect(401);
  });

  test('answers 403 for a disabled account', async () => {
    const payload = customerPayload();
    const created = await signUp(payload).expect(201);

    const { pool } = await import('./helpers.js');
    await pool.query('UPDATE users SET is_active = false WHERE user_id = $1', [
      created.body.user.user_id,
    ]);

    await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: payload.password })
      .expect(403);
  });
});

describe('GET /auth/me', () => {
  test('returns the signed-in account', async () => {
    const created = await signUp().expect(201);

    const response = await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${created.body.token}`)
      .expect(200);

    assert.equal(response.body.user.user_id, created.body.user.user_id);
    assert.equal(response.body.user.hashed_password, undefined);
  });

  test('answers 401 without a token', async () => {
    await request(app).get('/auth/me').expect(401);
  });

  test('answers 401 for a malformed token', async () => {
    await request(app).get('/auth/me').set('Authorization', 'Bearer not.a.token').expect(401);
  });

  test('answers 401 once the account is disabled, using the token issued before', async () => {
    const created = await signUp().expect(201);

    const { pool } = await import('./helpers.js');
    await pool.query('UPDATE users SET is_active = false WHERE user_id = $1', [
      created.body.user.user_id,
    ]);

    await request(app)
      .get('/auth/me')
      .set('Authorization', `Bearer ${created.body.token}`)
      .expect(401);
  });
});

describe('PUT /me', () => {
  test('changes the caller\'s own details', async () => {
    const created = await signUp().expect(201);
    const phone = uniquePhone();

    const response = await request(app)
      .put('/me')
      .set('Authorization', `Bearer ${created.body.token}`)
      .send({ first_name: 'Nourhan', phone_number: phone, address_city: 'Giza' })
      .expect(200);

    assert.equal(response.body.user.first_name, 'Nourhan');
    assert.equal(response.body.user.phone_number, phone);
    assert.equal(response.body.user.address_city, 'Giza');
  });

  test('refuses a phone number another account already uses', async () => {
    const first = customerPayload();
    await signUp(first).expect(201);

    const second = await signUp().expect(201);

    const response = await request(app)
      .put('/me')
      .set('Authorization', `Bearer ${second.body.token}`)
      .send({ phone_number: first.phone_number })
      .expect(409);

    assert.ok(response.body.error.fields.phone_number);
  });

  test('refuses a company account: that form lives on the company profile', async () => {
    const company = await signUp(companyPayload()).expect(201);

    await request(app)
      .put('/me')
      .set('Authorization', `Bearer ${company.body.token}`)
      .send({ first_name: 'Someone' })
      .expect(403);
  });

  test('accepts spaced phone numbers on registration and profile update', async () => {
    const created = await signUp(customerPayload({ phone_number: '010 5555 4444' })).expect(201);
    assert.equal(created.body.user.phone_number, '010 5555 4444');

    const updated = await request(app)
      .put('/me')
      .set('Authorization', `Bearer ${created.body.token}`)
      .send({ phone_number: '010 5555 4445' })
      .expect(200);
    assert.equal(updated.body.user.phone_number, '010 5555 4445');
  });
});

describe('PUT /me/password', () => {
  test('changes the password and the new one signs in', async () => {
    const payload = customerPayload();
    const created = await signUp(payload).expect(201);

    await request(app)
      .put('/me/password')
      .set('Authorization', `Bearer ${created.body.token}`)
      .send({ current_password: payload.password, new_password: 'a-brand-new-1' })
      .expect(204);

    await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: payload.password })
      .expect(401);

    await request(app)
      .post('/auth/login')
      .send({ email: payload.email, password: 'a-brand-new-1' })
      .expect(200);
  });

  test('answers 422 when the current password is wrong', async () => {
    const created = await signUp().expect(201);

    const response = await request(app)
      .put('/me/password')
      .set('Authorization', `Bearer ${created.body.token}`)
      .send({ current_password: 'wrong-one-1', new_password: 'a-brand-new-1' })
      .expect(422);

    assert.ok(response.body.error.fields.current_password);
  });

  test('refuses reusing the current password', async () => {
    const payload = customerPayload();
    const created = await signUp(payload).expect(201);

    const response = await request(app)
      .put('/me/password')
      .set('Authorization', `Bearer ${created.body.token}`)
      .send({ current_password: payload.password, new_password: payload.password })
      .expect(422);

    assert.ok(response.body.error.fields.new_password);
  });
});

describe('POST /auth/logout', () => {
  test('answers 204 and needs no token', async () => {
    await request(app).post('/auth/logout').expect(204);
  });
});
