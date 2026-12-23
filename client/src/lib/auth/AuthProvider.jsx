import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, session, setUnauthorizedHandler } from '../api.js'
import { AuthContext } from './context.js'

// Holds the signed-in user. On load, a saved token is checked with GET /auth/me (PLAN.md §4).
export default function AuthProvider({ children }) {
  const [state, setState] = useState(() => ({ status: session.get() ? 'loading' : 'signed-out', user: null }))

  useEffect(() => {
    setUnauthorizedHandler(() => setState({ status: 'signed-out', user: null }))
    return () => setUnauthorizedHandler(null)
  }, [])

  useEffect(() => {
    if (!session.get()) return
    let live = true
    api('/auth/me')
      .then(({ user }) => live && setState({ status: 'signed-in', user }))
      .catch(() => {
        if (!live) return
        session.set(null)
        setState({ status: 'signed-out', user: null })
      })
    return () => { live = false }
  }, [])

  const signIn = useCallback(({ token, user }) => {
    session.set(token)
    setState({ status: 'signed-in', user })
    return user
  }, [])

  const login = useCallback(
    async (credentials) => signIn(await api('/auth/login', { method: 'POST', body: credentials })),
    [signIn],
  )
  const register = useCallback(
    async (details) => signIn(await api('/auth/register', { method: 'POST', body: details })),
    [signIn],
  )
  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }) } catch { /* signing out locally is enough */ }
    session.set(null)
    setState({ status: 'signed-out', user: null })
  }, [])

  // After the user edits their own account (e.g. the company profile), keep the shell's copy in step.
  const updateUser = useCallback((changes) => {
    setState((s) => (s.user ? { ...s, user: { ...s.user, ...changes } } : s))
  }, [])

  const value = useMemo(() => ({ ...state, login, register, logout, updateUser }), [state, login, register, logout, updateUser])
  return <AuthContext value={value}>{children}</AuthContext>
}
