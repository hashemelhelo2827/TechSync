import { seed, SEED_VERSION } from './seed.js'

// The fake API's tables. Kept in localStorage so accounts made on the sign-up page survive a reload.
const KEY = 'techsync-mock-db'
let tables = load()

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    if (saved?.version === SEED_VERSION) return saved
  } catch { /* fall through to a fresh seed */ }
  return seed()
}

export const db = () => tables

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(tables)) } catch { /* memory only */ }
}

// Back to the seed (the demo panel's "Reset fake data", and between tests).
export function resetDb() {
  tables = seed()
  try { localStorage.removeItem(KEY) } catch { /* nothing saved */ }
}

export const nextId = (rows, key) => rows.reduce((max, row) => Math.max(max, row[key]), 0) + 1

const same = (a, b) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
export const findBy = (rows, key, value) => rows.find((row) => same(row[key], value))

// What the API returns for a user: never the password hash. Shape: docs/api/CONTRACT.md "User".
export function publicUser(id) {
  const t = db()
  const u = t.users.find((row) => row.user_id === id)
  if (!u) return null
  const { hashed_password: _hidden, ...out } = u
  if (u.user_type === 'staff') {
    const s = t.staff.find((row) => row.user_id === id)
    out.role = s.role
    out.privilege = s.privilege
    out.department_shift = s.department_shift
  } else if (u.user_type === 'company') {
    const c = t.companies.find((row) => row.user_id === id)
    out.company_name = c.company_name
    out.company_type = c.company_type
  } else if (u.user_type === 'customer') {
    out.preferred_language = t.customers.find((row) => row.user_id === id)?.preferred_language ?? 'en'
  } else if (u.user_type === 'technician') {
    const tech = t.technicians.find((row) => row.user_id === id)
    out.company_id = tech.company_id
    out.pending_company_id = tech.pending_company_id
  }
  return out
}
