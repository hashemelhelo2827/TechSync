// /disputes - customers and technicians open a dispute on their own payment or request (C29).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import * as staff from '../services/staff.service.js';

export const disputesRouter = Router();

disputesRouter.post(
  '/',
  requireAuth,
  requireType('customer', 'technician'),
  async (req, res) => {
    const result = await staff.createDispute(req.user, req.body ?? {});
    res.status(201).json(result);
  },
);
