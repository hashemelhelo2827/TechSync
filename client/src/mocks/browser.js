import { setupWorker } from 'msw/browser'
import { handlers } from './handlers/index.js'

// Started by main.jsx in development only (lib/env.js MOCKS_ON). Needs public/mockServiceWorker.js.
export const worker = setupWorker(...handlers)
