// /auth - sign up, sign in, the signed-in account, sign out
// (docs/api/CONTRACT.md "Auth").

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as auth from '../services/auth.service.js';
import { loginSchema, registerSchema } from '../validators/auth.js';

// The sign-in and sign-up forms show the fields themselves; parity found no
// difference in their top-level message, so it stays (D-101).
const FORM_MESSAGE = 'Please correct the highlighted fields.';

export const authRouter = Router();

authRouter.post('/register', validate(registerSchema, FORM_MESSAGE), async (req, res) => {
  const { token, user } = await auth.register(req.body);
  res.status(201).json({ token, user });
});

authRouter.post('/login', validate(loginSchema, FORM_MESSAGE), async (req, res) => {
  const { token, user } = await auth.login(req.body);
  res.status(200).json({ token, user });
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.status(200).json({ user: req.user });
});

// Tokens are not stored, so there is nothing to revoke: the client forgets the
// token and the call succeeds either way (docs/api/CONTRACT.md "POST /auth/logout").
authRouter.post('/logout', (_req, res) => {
  res.status(204).end();
});
