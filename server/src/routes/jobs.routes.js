// /jobs - running the job (Technician functionalities 6, 9).

import { Router } from 'express';
import { requireAuth, requireType } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as requests from '../services/requests.service.js';
import { jobStatusSchema } from '../validators/technician.js';

export const jobsRouter = Router();

jobsRouter.use(requireAuth, requireType('technician'));

jobsRouter.patch(
  '/:id/status',
  validate(jobStatusSchema),
  async (req, res) => {
    const { request } = await requests.updateJobStatus(req.user, req.params.id, req.body);
    res.status(200).json({ request });
  },
);

jobsRouter.post('/:id/invoice', async (req, res) => {
  const { request } = await requests.createInvoice(req.user, req.params.id);
  res.status(201).json({ request });
});
