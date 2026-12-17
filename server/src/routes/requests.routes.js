// /requests - post or book, track, cancel, pay, and the technician side:
// browse open work, bid, answer a direct booking (Customer 3, 5, 6, 7;
// Technician 4, 5; docs/api/CONTRACT.md "Job loop"). `/open` and `/mine` are
// registered ahead of `/:id`.

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import { DETAILS_MESSAGE, validate } from '../middleware/validate.js';
import * as requests from '../services/requests.service.js';
import {
  cancelRequestSchema,
  createRequestSchema,
  payRequestSchema,
} from '../validators/jobs.js';
import { bidSchema, respondBookingSchema } from '../validators/technician.js';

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

requestsRouter.get('/open', requireType('technician'), async (req, res) => {
  res.status(200).json(await requests.listOpenRequests(req.user));
});

requestsRouter.post(
  '/:id/bids',
  requireType('technician'),
  validate(bidSchema),
  async (req, res) => {
    const { bid } = await requests.createBid(req.user, req.params.id, req.body);
    res.status(201).json({ bid });
  },
);

requestsRouter.post(
  '/:id/accept',
  requireType('technician'),
  validate(respondBookingSchema),
  async (req, res) => {
    const { request } = await requests.acceptBooking(req.user, req.params.id, req.body);
    res.status(200).json({ request });
  },
);

requestsRouter.post(
  '/:id/decline',
  requireType('technician'),
  async (req, res) => {
    await requests.declineBooking(req.user, req.params.id);
    res.status(204).end();
  },
);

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
  validate(payRequestSchema, (fields) => fields.method ?? DETAILS_MESSAGE),
  async (req, res) => {
    const { request } = await requests.payRequest(req.user, req.params.id, req.body);
    res.status(201).json({ request });
  },
);
