// /staff and /support - the staff desk (PLAN.md §4 "Staff", "Support";
// docs/api/CONTRACT.md "Staff", "Staff: points rules"). One staff area serves
// admin and support alike, so both routers take any staff account (D-059).

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as staff from '../services/staff.service.js';
import * as rules from '../services/staffPoints.service.js';
import { forbidden } from '../utils/errors.js';

const staffOnly = [
  requireAuth,
  (req, _res, next) => {
    if (req.user.user_type !== 'staff') throw forbidden('Only staff can do this.');
    next();
  },
];

export const staffRouter = Router();
export const supportRouter = Router();
staffRouter.use(...staffOnly);
supportRouter.use(...staffOnly);

const ok = (fn) => async (req, res) => res.status(200).json(await fn(req));
const created = (fn) => async (req, res) => res.status(201).json(await fn(req));
const gone = (fn) => async (req, res) => {
  await fn(req);
  res.status(204).end();
};

staffRouter.get('/users', ok((req) => staff.listUsers(req.query)));
staffRouter.patch('/users/:id', ok((req) => staff.manageAccount(req.user, req.params.id, req.body ?? {})));
staffRouter.post('/admins', created((req) => staff.createAdmin(req.user, req.body ?? {})));
staffRouter.get('/payments', ok(() => staff.listPayments()));
staffRouter.get('/disputes', ok(() => staff.listDisputes()));
staffRouter.patch('/disputes/:id', ok((req) => staff.moveDispute(req.params.id, req.body ?? {})));
staffRouter.get('/audit', ok(() => staff.listAudit()));

staffRouter.get('/rewards', ok(() => rules.listRewards()));
staffRouter.post('/rewards', created((req) => rules.createReward(req.body ?? {})));
staffRouter.patch('/rewards/:id', ok((req) => rules.updateReward(req.params.id, req.body ?? {})));
staffRouter.delete('/rewards/:id', gone((req) => rules.deleteReward(req.params.id)));
staffRouter.get('/badges', ok(() => rules.listBadges()));
staffRouter.post('/badges', created((req) => rules.createBadge(req.body ?? {})));
staffRouter.patch('/badges/:id', ok((req) => rules.updateBadge(req.params.id, req.body ?? {})));
staffRouter.delete('/badges/:id', gone((req) => rules.deleteBadge(req.params.id)));
staffRouter.get('/challenges', ok(() => rules.listChallenges()));
staffRouter.post('/challenges', created((req) => rules.createChallenge(req.body ?? {})));
staffRouter.patch('/challenges/:id', ok((req) => rules.updateChallenge(req.params.id, req.body ?? {})));
staffRouter.delete('/challenges/:id', gone((req) => rules.deleteChallenge(req.params.id)));

supportRouter.get('/users/:id', ok((req) => staff.getAccount(req.params.id)));
supportRouter.get('/requests', ok(() => staff.listRequests()));
supportRouter.get('/tickets', ok(() => staff.listTickets()));
supportRouter.patch('/tickets/:id', ok((req) => staff.moveTicket(req.user, req.params.id, req.body ?? {})));
