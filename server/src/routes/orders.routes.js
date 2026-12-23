// /orders - placing an order (`sp_place_order`, Technician 8; customers too,
// D-078) and the caller's order history (Customer 9).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as history from '../services/history.service.js';
import * as orders from '../services/orders.service.js';
import { placeOrderSchema } from '../validators/technician.js';

export const ordersRouter = Router();

ordersRouter.get(
  '/mine',
  requireAuth,
  requireType('customer', 'technician'),
  async (req, res) => {
    res.status(200).json(await history.listMyOrders(req.user));
  },
);

ordersRouter.post(
  '/',
  requireAuth,
  requireType('customer', 'technician'),
  validate(placeOrderSchema),
  async (req, res) => {
    const { order } = await orders.placeOrder(req.user, req.body);
    res.status(201).json({ order });
  },
);

ordersRouter.patch(
  '/:id/cancel',
  requireAuth,
  requireType('customer', 'technician'),
  async (req, res) => {
    res.status(200).json(await orders.cancelMyOrder(req.user, req.params.id));
  },
);
