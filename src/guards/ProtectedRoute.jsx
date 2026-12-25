import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { hasTemporaryPassword } from '../services/auth.service'

export function ProtectedRoute({ children }) {
  const { isAuthenticated, loading, session } = useAuth()
  const loc = useLocation()

  if (loading) return <div style={{ padding: 40 }}>Cargando…</div>
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: loc }} />
  // Con la contraseña que llegó por correo, primero se elige una propia
  if (hasTemporaryPassword(session) && loc.pathname !== '/contrasena') {
    return <Navigate to="/contrasena" replace />
  }
  return children
}
