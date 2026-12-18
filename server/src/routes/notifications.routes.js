// /me/notifications - the signed-in account's notifications (PLAN.md §4
// "Common"; docs/api/CONTRACT.md "Notifications"; D-106). Every account type.

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as notifications from '../services/notifications.service.js';
import { markNotificationSchema } from '../validators/notifications.js';

export const notificationsRouter = Router();

notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req, res) => {
  res.status(200).json(await notifications.list(req.user));
});

notificationsRouter.post('/read-all', async (req, res) => {
  res.status(200).json(await notifications.readAll(req.user));
});

notificationsRouter.patch('/:id', validate(markNotificationSchema), async (req, res) => {
  res.status(200).json(await notifications.mark(req.user, req.params.id, req.body.is_read));
});
