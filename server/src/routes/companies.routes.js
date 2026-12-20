// /companies/me - a company's profile, inventory, orders, technicians,
// reviews and sales (PLAN.md §4 "Company"; docs/api/CONTRACT.md "Company").
// The account type and the company_type gates live in company.service.js
// (`companyOf`), so the 403 messages match the fake API's.

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as company from '../services/company.service.js';

export const companiesRouter = Router();

companiesRouter.use(requireAuth);

companiesRouter.get('/', async (req, res) => {
  res.status(200).json(await company.listPublicCompanies(req.query));
});

companiesRouter.get('/employers', async (_req, res) => {
  res.status(200).json(await company.listEmployers());
});

companiesRouter.get('/me', async (req, res) => {
  res.status(200).json(await company.getProfile(req.user));
});

companiesRouter.put('/me', async (req, res) => {
  res.status(200).json(await company.updateProfile(req.user, req.body ?? {}));
});

companiesRouter.get('/me/inventory', async (req, res) => {
  res.status(200).json(await company.listInventory(req.user));
});

companiesRouter.put('/me/inventory', async (req, res) => {
  res.status(200).json(await company.updateInventory(req.user, req.body ?? {}));
});

companiesRouter.post('/me/parts', async (req, res) => {
  res.status(201).json(await company.addPart(req.user, req.body ?? {}));
});

companiesRouter.get('/me/orders', async (req, res) => {
  res.status(200).json(await company.listOrders(req.user));
});

companiesRouter.patch('/me/orders/:id', async (req, res) => {
  res.status(200).json(await company.moveOrder(req.user, req.params.id, req.body?.status));
});

companiesRouter.get('/me/requests', async (req, res) => {
  res.status(200).json(await company.listRequests(req.user));
});

companiesRouter.get('/me/technicians', async (req, res) => {
  res.status(200).json(await company.listTechnicians(req.user));
});

companiesRouter.post('/me/technicians', async (req, res) => {
  res.status(200).json(await company.answerTechnician(req.user, req.body ?? {}));
});

companiesRouter.delete('/me/technicians/:id', async (req, res) => {
  const result = await company.removeTechnician(req.user, req.params.id);
  res.status(200).json(result);
});

companiesRouter.get('/me/reviews', async (req, res) => {
  res.status(200).json(await company.listReviews(req.user));
});

companiesRouter.get('/me/sales', async (req, res) => {
  res.status(200).json(await company.sales(req.user));
});

companiesRouter.get('/:id', async (req, res) => {
  res.status(200).json(await company.getPublicCompany(req.params.id));
});
