// /parts - the supplier catalog, listed parts only (Technician 7; customers
// too, D-047/D-078).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import * as orders from '../services/orders.service.js';

export const partsRouter = Router();

partsRouter.get(
  '/',
  requireAuth,
  requireType('customer', 'technician'),
  async (req, res) => {
    res.status(200).json(await orders.listParts(req.query));
  },
);
