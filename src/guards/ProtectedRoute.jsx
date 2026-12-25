import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth()
  const loc = useLocation()

  if (loading) return <div style={{ padding: 40 }}>Cargando…</div>
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: loc }} />
  return children
}
