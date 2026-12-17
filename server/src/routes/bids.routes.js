// /bids - accepting a bid (Customer functionality 5, `sp_accept_bid`).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import * as requests from '../services/requests.service.js';

export const bidsRouter = Router();

bidsRouter.post('/:id/accept', requireAuth, requireType('customer'), async (req, res) => {
  const { request } = await requests.acceptBid(req.user, req.params.id);
  res.status(200).json({ request });
});
