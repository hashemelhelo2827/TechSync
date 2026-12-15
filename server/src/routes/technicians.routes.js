// /technicians - search and public profiles (Customer functionalities 2, 4, 5).
// The caller's own slots (`/technicians/me/slots`, Technician functionality 3)
// join this router in the technician PR, ahead of `/:id`.

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as technicians from '../services/technicians.service.js';

export const techniciansRouter = Router();

techniciansRouter.get('/', requireAuth, async (req, res) => {
  const filters = technicians.parseTechnicianFilters(req.query);
  res.status(200).json(await technicians.searchTechnicians(filters));
});

techniciansRouter.get('/:id', requireAuth, async (req, res) => {
  res.status(200).json(await technicians.getTechnicianProfile(req.params.id));
});
