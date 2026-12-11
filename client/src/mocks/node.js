import { setupServer } from 'msw/node'
import { handlers } from './handlers/index.js'

// The same fake API for the tests (src/test/setup.js).
export const server = setupServer(...handlers)
