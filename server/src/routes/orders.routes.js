// /orders - the caller's order history (Customer functionality 9, Technician
// 8). Placing an order (`POST /orders`, `sp_place_order`) joins in the
// technician PR.

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import * as history from '../services/history.service.js';

export const ordersRouter = Router();

ordersRouter.get(
  '/mine',
  requireAuth,
  requireType('customer', 'technician'),
  async (req, res) => {
    res.status(200).json(await history.listMyOrders(req.user));
  },
);
