// /staff and /support - the staff desk (PLAN.md §4 "Staff", "Support";
// docs/api/CONTRACT.md "Staff", "Staff: points rules"). One staff area serves
// admin and support alike, so both routers take any staff account (D-059).

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as staff from '../services/staff.service.js';
import * as rules from '../services/staffPoints.service.js';
import * as staffCatalog from '../services/staffCatalog.service.js';
import { forbidden } from '../utils/errors.js';

const staffOnly = [
  requireAuth,
  (req, _res, next) => {
    if (req.user.user_type !== 'staff') throw forbidden('Only staff can do this.');
    next();
  },
];

const adminOnly = (req, _res, next) => {
  if (req.user.role !== 'admin') throw forbidden('Only admins can manage staff accounts.');
  next();
};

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
staffRouter.post('/admins', adminOnly, created((req) => staff.createAdmin(req.user, req.body ?? {})));
staffRouter.delete('/admins/:id', adminOnly, gone((req) => staff.deleteAdmin(req.user, req.params.id)));
staffRouter.get('/payments', ok(() => staff.listPayments()));
staffRouter.patch('/payments/:id', ok((req) => staff.decidePayment(req.user, req.params.id, req.body ?? {})));
staffRouter.put('/payment-accounts', adminOnly, ok((req) => staff.updatePaymentAccounts(req.user, req.body ?? {})));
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

staffRouter.get('/categories', ok(() => staffCatalog.listCategories()));
staffRouter.post('/categories', created((req) => staffCatalog.createCategory(req.body ?? {})));
staffRouter.patch('/categories/:id', ok((req) => staffCatalog.updateCategory(req.params.id, req.body ?? {})));
staffRouter.delete('/categories/:id', gone((req) => staffCatalog.deleteCategory(req.params.id)));
staffRouter.get('/services', ok(() => staffCatalog.listServices()));
staffRouter.post('/services', created((req) => staffCatalog.createService(req.body ?? {})));
staffRouter.patch('/services/:id', ok((req) => staffCatalog.updateService(req.params.id, req.body ?? {})));
staffRouter.delete('/services/:id', gone((req) => staffCatalog.deleteService(req.params.id)));
staffRouter.get('/parts', ok(() => staffCatalog.listParts()));
staffRouter.post('/parts', created((req) => staffCatalog.createPart(req.body ?? {})));
staffRouter.patch('/parts/:id', ok((req) => staffCatalog.updatePart(req.params.id, req.body ?? {})));
staffRouter.delete('/parts/:id', gone((req) => staffCatalog.deletePart(req.params.id)));
staffRouter.get('/tiers', ok(() => staffCatalog.listTiers()));
staffRouter.post('/tiers', created((req) => staffCatalog.createTier(req.body ?? {})));
staffRouter.patch('/tiers/:name', ok((req) => staffCatalog.updateTier(req.params.name, req.body ?? {})));
staffRouter.delete('/tiers/:name', gone((req) => staffCatalog.deleteTier(req.params.name)));
staffRouter.get('/point-rules', ok(() => staffCatalog.listPointRules()));
staffRouter.post('/point-rules', created((req) => staffCatalog.createPointRule(req.body ?? {})));
staffRouter.patch('/point-rules/:id', ok((req) => staffCatalog.updatePointRule(req.params.id, req.body ?? {})));
staffRouter.delete('/point-rules/:id', gone((req) => staffCatalog.deletePointRule(req.params.id)));

supportRouter.get('/users/:id', ok((req) => staff.getAccount(req.params.id)));
supportRouter.get('/requests', ok(() => staff.listRequests()));
supportRouter.get('/tickets', ok(() => staff.listTickets()));
supportRouter.patch('/tickets/:id', ok((req) => staff.moveTicket(req.user, req.params.id, req.body ?? {})));
