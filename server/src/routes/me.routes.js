// /me - the caller's own account (docs/api/CONTRACT.md "Account", D-047, D-073).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as auth from '../services/auth.service.js';
import * as technicians from '../services/technicians.service.js';
import { passwordSchema, updateMeSchema } from '../validators/auth.js';
import { updateTechnicianSchema } from '../validators/technician.js';

export const meRouter = Router();

meRouter.use(requireAuth);

meRouter.put('/', validate(updateMeSchema), async (req, res) => {
  const user = await auth.updateMe(req.user, req.body);
  res.status(200).json({ user });
});

meRouter.put('/password', validate(passwordSchema, 'The password was not changed.'), async (req, res) => {
  await auth.changePassword(req.user.user_id, req.body.current_password, req.body.new_password);
  res.status(204).end();
});

// Technician functionality 2 (professional profile) and 12 (stats), D-047/D-083.
meRouter.get('/technician', requireType('technician'), async (req, res) => {
  res.status(200).json(await technicians.getMyTechnicianProfile(req.user));
});

meRouter.put(
  '/technician',
  requireType('technician'),
  validate(updateTechnicianSchema),
  async (req, res) => {
    res.status(200).json(await technicians.updateMyTechnicianProfile(req.user, req.body));
  },
);

meRouter.post('/technician/company', requireType('technician'), async (req, res) => {
  res.status(200).json(await technicians.requestJoinCompany(req.user, req.body ?? {}));
});

meRouter.delete('/technician/company', requireType('technician'), async (req, res) => {
  res.status(200).json(await technicians.leaveCompany(req.user));
});

meRouter.get('/stats', requireType('technician'), async (req, res) => {
  res.status(200).json(await technicians.getMyStats(req.user));
});
