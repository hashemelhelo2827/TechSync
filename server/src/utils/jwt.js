// Tokens.
//
// The payload carries only the account id: everything else is read from the
// database on each request, so a change to a role, a company link or `is_active`
// takes effect immediately instead of when the token happens to expire.

import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function signToken(userId) {
  return jwt.sign({}, env.JWT_SECRET, {
    subject: String(userId),
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

/** Returns the account id, or throws if the token is missing, expired or forged. */
export function verifyToken(token) {
  const payload = jwt.verify(token, env.JWT_SECRET);
  const userId = Number(payload.sub);
  if (!Number.isInteger(userId) || userId <= 0) throw new Error('bad subject');
  return userId;
}
