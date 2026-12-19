// /me - the caller's own account (docs/api/CONTRACT.md "Account", D-047, D-073).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as auth from '../services/auth.service.js';
import * as customerAssets from '../services/customerAssets.service.js';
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

// Customer assets (vehicles + household_assets) and family_links (D-124).
meRouter.get('/assets', requireType('customer'), async (req, res) => {
  res.status(200).json(await customerAssets.listMyAssets(req.user));
});

meRouter.post('/assets', requireType('customer'), async (req, res) => {
  res.status(201).json(await customerAssets.createMyAsset(req.user, req.body ?? {}));
});

meRouter.patch('/assets/:id', requireType('customer'), async (req, res) => {
  res.status(200).json(await customerAssets.updateMyAsset(req.user, req.params.id, req.body ?? {}));
});

meRouter.delete('/assets/:id', requireType('customer'), async (req, res) => {
  await customerAssets.deleteMyAsset(req.user, req.params.id);
  res.status(204).end();
});

meRouter.get('/family', requireType('customer'), async (req, res) => {
  res.status(200).json(await customerAssets.listMyFamily(req.user));
});

meRouter.post('/family', requireType('customer'), async (req, res) => {
  res.status(201).json(await customerAssets.addFamilyMember(req.user, req.body ?? {}));
});

meRouter.delete('/family/:id', requireType('customer'), async (req, res) => {
  await customerAssets.removeFamilyMember(req.user, req.params.id);
  res.status(204).end();
});
