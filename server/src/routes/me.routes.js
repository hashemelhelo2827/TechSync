// /me - the caller's own account (docs/api/CONTRACT.md "Account", D-047, D-073).

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as auth from '../services/auth.service.js';
import { passwordSchema, updateMeSchema } from '../validators/auth.js';

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.put('/', validate(updateMeSchema), async (req, res) => {
  const user = await auth.updateMe(req.user, req.body);
  res.status(200).json({ user });
});

meRouter.put('/password', validate(passwordSchema), async (req, res) => {
  await auth.changePassword(req.user.user_id, req.body.current_password, req.body.new_password);
  res.status(204).end();
});
