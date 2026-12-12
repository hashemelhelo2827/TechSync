import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import App from '../App.jsx'
import { session } from '../lib/api.js'

// Render the whole app at a path, optionally already signed in as a seed user (src/mocks/seed.js).
export function renderApp(path, { as } = {}) {
  if (as) session.set(`mock.${as}`)
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)
  return user
}

// Seed user ids, by what they are useful for in a test.
export const SEED = {
  staff: 1, // Nour Hassan: the one staff account, admin and support work together (D-059)
  customer: 3,
  technician: 5,
  companyBoth: 7, // Delta Auto Care: employs technicians and sells parts
  companyTechniciansOnly: 8, // Cairo Cool Services
  companyPartsOnly: 9, // Masr Spare Parts
}
