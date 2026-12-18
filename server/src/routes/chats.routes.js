// /chats - conversations between any two accounts (PLAN.md §4 "Common";
// docs/api/CONTRACT.md "Chats"; D-072, D-075). Every account type.

import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import * as chats from '../services/chats.service.js';

export const chatsRouter = Router();

chatsRouter.use(requireAuth);

chatsRouter.get('/', async (req, res) => {
  res.status(200).json(await chats.listChats(req.user));
});

chatsRouter.post('/', async (req, res) => {
  const { created, chat } = await chats.startChat(req.user, req.body ?? {});
  res.status(created ? 201 : 200).json({ chat });
});

chatsRouter.get('/:id/messages', async (req, res) => {
  res.status(200).json(await chats.readMessages(req.user, req.params.id));
});

chatsRouter.post('/:id/messages', async (req, res) => {
  res.status(201).json(await chats.sendMessage(req.user, req.params.id, req.body ?? {}));
});

chatsRouter.patch('/:id', async (req, res) => {
  res.status(200).json(await chats.moveChat(req.user, req.params.id, req.body?.status));
});
