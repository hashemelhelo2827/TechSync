// /technicians - search, public profiles, and the caller's own availability
// slots (Customer 2, 4, 5; Technician 3). `/me/slots` is registered ahead of
// `/:id` so "me" is never read as an account id.

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as technicians from '../services/technicians.service.js';
import { slotSchema } from '../validators/technician.js';

export const techniciansRouter = Router();

techniciansRouter.get('/', requireAuth, async (req, res) => {
  const filters = technicians.parseTechnicianFilters(req.query);
  res.status(200).json(await technicians.searchTechnicians(filters));
});

techniciansRouter.get(
  '/me/slots',
  requireAuth,
  requireType('technician'),
  async (req, res) => {
    res.status(200).json(await technicians.listMySlots(req.user));
  },
);

techniciansRouter.post(
  '/me/slots',
  requireAuth,
  requireType('technician'),
  validate(slotSchema),
  async (req, res) => {
    const { slot } = await technicians.createSlot(req.user, req.body);
    res.status(201).json({ slot });
  },
);

techniciansRouter.delete(
  '/me/slots/:id',
  requireAuth,
  requireType('technician'),
  async (req, res) => {
    await technicians.deleteSlot(req.user, req.params.id);
    res.status(204).end();
  },
);

techniciansRouter.get('/:id', requireAuth, async (req, res) => {
  res.status(200).json(await technicians.getTechnicianProfile(req.params.id));
});
