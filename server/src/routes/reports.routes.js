// /reports - the eight managerial and three detailed reports (PLAN.md §3.3,
// §4 "Common"; docs/api/CONTRACT.md "Reports"). Staff only (D-059).

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as reports from '../services/reports.service.js';
import { forbidden } from '../utils/errors.js';

export const reportsRouter = Router();

reportsRouter.use(requireAuth, (req, _res, next) => {
  if (req.user.user_type !== 'staff') throw forbidden('Only staff can see reports.');
  next();
});

reportsRouter.get('/', async (req, res) => {
  res.status(200).json(await reports.overview(req.query));
});

reportsRouter.get('/managerial/:key', async (req, res) => {
  res.status(200).json(await reports.managerial(req.params.key, req.query));
});

reportsRouter.get('/detailed/:key', async (req, res) => {
  res.status(200).json(await reports.detailed(req.params.key, req.query));
});
