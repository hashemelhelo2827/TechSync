import { HttpResponse } from 'msw'
import { db } from '../db.js'

// Shared by the fake API's handlers. Error shape: docs/api/CONTRACT.md "Conventions".
export const fail = (status, message, fields) => HttpResponse.json({ error: { message, fields } }, { status })

export const blank = (v) => v === undefined || v === null || String(v).trim() === ''
export const clean = (v) => (blank(v) ? null : String(v).trim())

// The signed-in user's id from the fake token ("Bearer mock.<user_id>"), or null.
export function currentUserId(request) {
  const match = /^Bearer mock\.(\d+)$/.exec(request.headers.get('Authorization') ?? '')
  const id = match && Number(match[1])
  return id && db().users.some((u) => u.user_id === id && u.is_active) ? id : null
}

// A stand-in for bcrypt so a password made on the sign-up or settings page is not kept as typed.
export async function hash(password) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password))
  return `mock-sha256:${[...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')}`
}

// Trigram similarity matching mirroring PostgreSQL pg_trgm word_similarity (D-123).
function trigrams(str) {
  const s = `  ${String(str).toLowerCase().trim()} `
  const out = new Set()
  for (let i = 0; i <= s.length - 3; i++) out.add(s.slice(i, i + 3))
  return out
}

export function trgmMatch(haystack, needle, threshold = 0.35) {
  if (!needle) return true
  if (!haystack) return false
  const h = String(haystack).toLowerCase()
  const n = String(needle).toLowerCase().trim()
  if (!n) return true
  if (h.includes(n)) return true
  const nt = trigrams(n)
  if (!nt.size) return false
  const ht = trigrams(h)
  let shared = 0
  for (const g of nt) if (ht.has(g)) shared++
  return shared / nt.size >= threshold
}
