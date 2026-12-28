import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { signInAsTest, googleErrorMessage } from '../../services/auth.service'
import { useAuth } from '../../hooks/useAuth'
import Button from '../../components/Button'
import LoadError from '../../components/LoadError'
import AuthLayout from './AuthLayout'

const ACCOUNTS = [
  ['alumno.prueba@uni.pe', 'Alumno de Estadística (EPIES)'],
  ['alumno.epiec@uni.pe', 'Alumno de Economía (EPIEC)'],
  ['secretaria.prueba@uni.pe', 'Secretaría'],
  ['admin.prueba@uni.pe', 'Admin']
]

export default function Login() {
  const { isAuthenticated, role, loading, loadFailed, retry } = useAuth()
  const [error, setError] = useState(googleErrorMessage)
  const [busy, setBusy]   = useState(false)
  const loc = useLocation()

  async function onEnter(email) {
    setBusy(true); setError(null)
    try {
      await signInAsTest(email)
      setBusy(false)
    } catch (err) {
      setError(err.message ?? 'No se pudo entrar')
      setBusy(false)
    }
  }

  if (loading) return <div style={{ padding: 40 }}>Cargando…</div>
  if (loadFailed) return <LoadError onRetry={retry} />
  // Al volver de Google ya hay sesión
  if (isAuthenticated && role && !busy) return <Navigate to={loc.state?.from?.pathname ?? '/'} replace />

  return (
    <AuthLayout>
      <div className="auth__card">
        <h1 className="auth__title">SICHA <span className="serif-accent">de prueba</span></h1>
        <p className="auth__sub">Todo aquí es ficticio: los alumnos reales no lo ven. ¿Cómo quieres entrar?</p>

        {error && <div className="auth__error" role="alert">{error}</div>}

        <div style={{ display: 'grid', gap: 12 }}>
          {ACCOUNTS.map(([email, label]) => (
            <Button key={email} type="button" disabled={busy} onClick={() => onEnter(email)}>{label}</Button>
          ))}
        </div>
        <p className="auth__foot"><Link to="/privacidad">Privacidad</Link> · <Link to="/condiciones">Condiciones de uso</Link></p>
      </div>
    </AuthLayout>
  )
}
