import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

export function RoleGate({ allow, children }) {
  const { role, loading } = useAuth()
  if (loading) return <div style={{ padding: 40 }}>Cargando…</div>
  if (!allow.includes(role)) return <Navigate to="/" replace />
  return children
}
