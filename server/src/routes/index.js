// One router per endpoint group of PLAN.md §4. A new endpoint joins an existing
// group or adds a group to §4; there is no endpoint without a section.

import { Router } from 'express';
import { authRouter } from './auth.routes.js';
import { meRouter } from './me.routes.js';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/me', meRouter);
