// Who is calling.
//
// The token carries an id and nothing else, so the account is read on every
// request: a deactivated account or a changed user_type takes effect at once,
// not when the token expires. The raw row is deliberately not kept on the
// request, so a stray `res.json(req.user)` cannot print a password hash.

import { loadUserRow, toPublicUser } from '../services/user.service.js';
import { forbidden, unauthorized } from '../utils/errors.js';
import { verifyToken } from '../utils/jwt.js';

export async function requireAuth(req, _res, next) {
  const header = req.get('authorization') ?? '';
  const [scheme, token] = header.split(' ');

  if (!/^Bearer$/i.test(scheme ?? '') || !token) throw unauthorized('Your session has ended. Sign in again.');

  let userId;
  try {
    userId = verifyToken(token);
  } catch {
    throw unauthorized('Your session has ended. Sign in again.');
  }

  const row = await loadUserRow(userId);
  if (!row) throw unauthorized('Your session has ended. Sign in again.');

  // docs/api/CONTRACT.md "GET /auth/me": a disabled account is a 401, because
  // the client then forgets the token. Only /auth/login answers 403 for it.
  if (!row.is_active) throw unauthorized('This account is disabled. Contact an administrator.');

  req.user = toPublicUser(row);
  next();
}

/** Gate an endpoint on the account type (report §5 item 14). */
export function requireType(...types) {
  return (req, _res, next) => {
    if (!types.includes(req.user.user_type)) throw forbidden();
    next();
  };
}

/** Both staff roles pass: one staff area serves admin and support alike (D-059). */
export const requireStaff = requireType('staff');
