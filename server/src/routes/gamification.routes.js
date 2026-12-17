// Royal Points: points and badges, the leaderboard, challenges and rewards
// (PLAN.md §4 "Common", §5; docs/api/CONTRACT.md "Points and badges").
// Mounted at the API root because its paths sit in three groups (`/me/*`,
// `/leaderboard`, `/challenges`, `/rewards`); staff get 403 from the service.

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as points from '../services/points.service.js';

export const gamificationRouter = Router();

gamificationRouter.get('/me/points', requireAuth, async (req, res) => {
  res.status(200).json(await points.myPoints(req.user));
});

gamificationRouter.get('/me/badges', requireAuth, async (req, res) => {
  res.status(200).json(await points.myBadges(req.user));
});

gamificationRouter.get('/leaderboard', requireAuth, async (req, res) => {
  res.status(200).json(await points.leaderboard(req.user, req.query));
});

gamificationRouter.get('/challenges', requireAuth, async (req, res) => {
  res.status(200).json(await points.listChallenges(req.user));
});

gamificationRouter.post('/challenges/:id/join', requireAuth, async (req, res) => {
  res.status(201).json(await points.joinChallenge(req.user, req.params.id));
});

gamificationRouter.get('/rewards', requireAuth, async (req, res) => {
  res.status(200).json(await points.listRewards(req.user));
});

gamificationRouter.post('/rewards/:id/redeem', requireAuth, async (req, res) => {
  res.status(201).json(await points.redeem(req.user, req.params.id));
});
