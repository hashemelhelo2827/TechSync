// /services - the catalog the request form reads (D-044, D-083).

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as catalog from '../services/catalog.service.js';

export const catalogRouter = Router();

catalogRouter.get('/', requireAuth, async (_req, res) => {
  res.status(200).json(await catalog.getServices());
});
