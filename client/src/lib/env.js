// Where the API lives, and whether the fake one in src/mocks/ answers instead (DECISIONS D-033).
// Copy client/.env.example to client/.env.local to change either.

// Empty means "same origin as the page". Set it once the server's address is fixed.
export const API_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

// The fake API runs in development and tests until the real server is wired in. It is never
// part of a production build. Set VITE_API_MOCKS=off to talk to a real server in development.
export const MOCKS_ON = import.meta.env.DEV && import.meta.env.VITE_API_MOCKS !== 'off'
