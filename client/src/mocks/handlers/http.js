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
