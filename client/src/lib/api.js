import { API_URL } from './env.js'

// The one place the client talks to the server. Request and response shapes: docs/api/CONTRACT.md.

const TOKEN_KEY = 'techsync-token'

// The JWT from /auth/login or /auth/register (PLAN.md W11), sent as a Bearer header.
export const session = {
  get() {
    try { return localStorage.getItem(TOKEN_KEY) } catch { return null }
  },
  set(token) {
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token)
      else localStorage.removeItem(TOKEN_KEY)
    } catch { /* storage blocked: the session lasts until the tab closes */ }
  },
}

// A failed request. `fields` maps a form field name to its message, so forms can show it in place.
export class ApiError extends Error {
  constructor(status, message, fields = {}) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.fields = fields
  }
}

let unauthorizedHandler = null
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn
}

export async function api(path, { method = 'GET', body, signal } = {}) {
  const headers = { Accept: 'application/json' }
  const token = session.get()
  if (token) headers.Authorization = `Bearer ${token}`
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let res
  try {
    res = await fetch(new URL(API_URL + path, window.location.origin), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    })
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new ApiError(0, "Can't reach TechSync. Check your connection and try again.")
  }

  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login') && token) {
      session.set(null)
      unauthorizedHandler?.()
    }
    throw new ApiError(res.status, data?.error?.message ?? `The server answered ${res.status}. Try again.`, data?.error?.fields)
  }
  return data
}
