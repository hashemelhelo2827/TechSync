// /tickets - any authenticated user (customer, technician, company, staff)
// submits support tickets or complaints for admins/support to review (D-128).

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as staff from '../services/staff.service.js';

export const ticketsRouter = Router();
ticketsRouter.use(requireAuth);

ticketsRouter.get('/mine', async (req, res) => {
  res.status(200).json(await staff.listMyTickets(req.user));
});

ticketsRouter.post('/', async (req, res) => {
  res.status(201).json(await staff.createTicket(req.user, req.body ?? {}));
});
