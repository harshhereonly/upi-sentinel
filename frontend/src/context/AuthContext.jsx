import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { authApi } from '../api/endpoints'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('token')))

  // Restore session from a stored token (validated by the server, never trusted blindly).
  useEffect(() => {
    if (!localStorage.getItem('token')) return
    authApi.me().then((r) => setUser(r.data)).catch(() => localStorage.removeItem('token')).finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    const onExpired = () => setUser(null)
    window.addEventListener('auth:expired', onExpired)
    return () => window.removeEventListener('auth:expired', onExpired)
  }, [])

  const finish = (r) => {
    localStorage.setItem('token', r.data.token)
    setUser(r.data.user)
    return r.data.user
  }
  const login = useCallback(async (body) => finish(await authApi.login(body)), [])
  const register = useCallback(async (body) => finish(await authApi.register(body)), [])
  const logout = useCallback(async () => {
    try { await authApi.logout() } catch { /* token may already be invalid */ }
    localStorage.removeItem('token')
    setUser(null)
  }, [])

  const value = useMemo(() => ({ user, loading, login, register, logout, isAdmin: user?.role === 'ADMIN' }), [user, loading, login, register, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext)
