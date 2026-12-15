// /requests - post or book, track, cancel, pay (Customer functionalities
// 3, 5, 6, 7; docs/api/CONTRACT.md "Job loop").
// Technician-side routes (`/open`, `/:id/bids`, `/:id/accept|decline`) join in
// the technician PR, ahead of `/:id`.

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as requests from '../services/requests.service.js';
import {
  cancelRequestSchema,
  createRequestSchema,
  payRequestSchema,
} from '../validators/jobs.js';

export const requestsRouter = Router();

requestsRouter.use(requireAuth);

requestsRouter.post(
  '/',
  requireType('customer'),
  validate(createRequestSchema),
  async (req, res) => {
    const { request } = await requests.createRequest(req.user, req.body);
    res.status(201).json({ request });
  },
);

requestsRouter.get('/mine', requireType('customer', 'technician'), async (req, res) => {
  res.status(200).json(await requests.listMyRequests(req.user));
});

requestsRouter.get('/:id', async (req, res) => {
  res.status(200).json(await requests.getRequest(req.user, req.params.id));
});

requestsRouter.patch(
  '/:id',
  requireType('customer'),
  validate(cancelRequestSchema),
  async (req, res) => {
    const { request } = await requests.cancelRequest(req.user, req.params.id);
    res.status(200).json({ request });
  },
);

requestsRouter.post(
  '/:id/pay',
  requireType('customer'),
  validate(payRequestSchema),
  async (req, res) => {
    const { request } = await requests.payRequest(req.user, req.params.id, req.body);
    res.status(201).json({ request });
  },
);
