// /payments - the caller's payment history (Customer functionality 9).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import * as history from '../services/history.service.js';
import * as staff from '../services/staff.service.js';

export const paymentsRouter = Router();

paymentsRouter.get('/accounts', requireAuth, async (req, res) => {
  res.status(200).json(await staff.getPaymentAccounts(req.user));
});

paymentsRouter.get(
  '/mine',
  requireAuth,
  requireType('customer', 'technician'),
  async (req, res) => {
    res.status(200).json(await history.listMyPayments(req.user));
  },
);
