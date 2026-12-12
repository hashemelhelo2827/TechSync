import { createContext, useContext } from 'react'

export const AuthContext = createContext(null)

// { status: 'loading' | 'signed-in' | 'signed-out', user, login, register, logout, updateUser }
export function useAuth() {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>.')
  return auth
}
