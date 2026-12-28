import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import LoadError from '../components/LoadError'

export function ProtectedRoute({ children }) {
  const { isAuthenticated, loading, loadFailed, retry } = useAuth()
  const loc = useLocation()

  if (loading) return <div style={{ padding: 40 }}>Cargando…</div>
  if (loadFailed) return <LoadError onRetry={retry} />
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: loc }} />
  return children
}
