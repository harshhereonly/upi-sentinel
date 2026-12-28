import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useServerStatus } from '../context/ServerStatusContext'
import { Spinner } from '../components/ui'

export default function ProtectedRoute({ roles }) {
  const { user, loading } = useAuth()
  const { ready, seconds } = useServerStatus()
  const location = useLocation()
  if (loading) return <Spinner label={ready || seconds < 3 ? 'Restoring session…' : `Waking up the demo server… ${seconds}s`} />
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />
  return <Outlet />
}
