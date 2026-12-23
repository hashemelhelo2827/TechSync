// One router per endpoint group of PLAN.md §4. A new endpoint joins an existing
// group or adds a group to §4; there is no endpoint without a section.

import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { bidsRouter } from './bids.routes.js';
import { catalogRouter } from './catalog.routes.js';
import { chatsRouter } from './chats.routes.js';
import { companiesRouter } from './companies.routes.js';
import { disputesRouter } from './disputes.routes.js';
import { gamificationRouter } from './gamification.routes.js';
import { jobsRouter } from './jobs.routes.js';
import { meRouter } from './me.routes.js';
import { notificationsRouter } from './notifications.routes.js';
import { ordersRouter } from './orders.routes.js';
import { partsRouter } from './parts.routes.js';
import { paymentsRouter } from './payments.routes.js';
import { reportsRouter } from './reports.routes.js';
import { requestsRouter } from './requests.routes.js';
import { reviewsRouter } from './reviews.routes.js';
import { staffRouter, supportRouter } from './staff.routes.js';
import { techniciansRouter } from './technicians.routes.js';
import { ticketsRouter } from './tickets.routes.js';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/me/notifications', notificationsRouter);
apiRouter.use('/me', meRouter);
apiRouter.use('/services', catalogRouter);
apiRouter.use('/technicians', techniciansRouter);
apiRouter.use('/requests', requestsRouter);
apiRouter.use('/bids', bidsRouter);
apiRouter.use('/reviews', reviewsRouter);
apiRouter.use('/payments', paymentsRouter);
apiRouter.use('/orders', ordersRouter);
apiRouter.use('/parts', partsRouter);
apiRouter.use('/jobs', jobsRouter);
apiRouter.use('/companies', companiesRouter);
apiRouter.use('/disputes', disputesRouter);
apiRouter.use('/reports', reportsRouter);
apiRouter.use('/chats', chatsRouter);
apiRouter.use('/tickets', ticketsRouter);
apiRouter.use('/staff', staffRouter);
apiRouter.use('/support', supportRouter);
// Points paths span `/me/*`, `/leaderboard`, `/challenges` and `/rewards`.
apiRouter.use(gamificationRouter);
