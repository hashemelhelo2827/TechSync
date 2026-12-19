// Serverless entrypoint for Vercel Functions (D-115).
// Builds the Express app without opening a TCP listening port.

import { createApp } from './app.js';

export default createApp();
