// /payments - the caller's payment history (Customer functionality 9).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import * as history from '../services/history.service.js';

export const paymentsRouter = Router();

paymentsRouter.get(
  '/mine',
  requireAuth,
  requireType('customer', 'technician'),
  async (req, res) => {
    res.status(200).json(await history.listMyPayments(req.user));
  },
);
