// /reviews - rating the technician after a job (Customer functionality 8).

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as reviews from '../services/reviews.service.js';
import { reviewSchema } from '../validators/jobs.js';

export const reviewsRouter = Router();

reviewsRouter.post('/', requireAuth, validate(reviewSchema), async (req, res) => {
  const { review } = await reviews.createReview(req.user, req.body);
  res.status(201).json({ review });
});
