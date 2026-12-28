import { useState } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { signInWithGoogle, googleErrorMessage } from '../../services/auth.service'
import { useAuth } from '../../hooks/useAuth'
import Button from '../../components/Button'
import LoadError from '../../components/LoadError'
import AuthLayout from './AuthLayout'

export default function Login() {
  const { isAuthenticated, role, loading, loadFailed, retry } = useAuth()
  const [error, setError] = useState(googleErrorMessage)
  const [busy, setBusy]   = useState(false)
  const loc = useLocation()

  async function onGoogle() {
    setBusy(true); setError(null)
    try {
      await signInWithGoogle()   // la página se va a Google
    } catch (err) {
      setError(err.message ?? 'No se pudo abrir Google')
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
        <h1 className="auth__title">Bienvenido a <span className="serif-accent">SICHA</span></h1>
        <p className="auth__sub">Entra con tu correo UNI.</p>

        {error && <div className="auth__error" role="alert">{error}</div>}

        <Button type="button" disabled={busy} onClick={onGoogle}>
          <span className="auth__google"><GoogleMark /> Entrar con Google</span>
        </Button>
        <p className="auth__foot"><Link to="/privacidad">Privacidad</Link> · <Link to="/condiciones">Condiciones de uso</Link></p>
      </div>
    </AuthLayout>
  )
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.7 1.2 9.2 3.6l6.9-6.9C35.9 2.4 30.5 0 24 0 14.6 0 6.5 5.4 2.6 13.2l8 6.2C12.4 13.7 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.2 5.5-4.8 7.2l7.7 6C44.4 38 47 31.8 47 24.6z" />
      <path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-8-6.2a24 24 0 0 0 0 21.6z" />
      <path fill="#34A853" d="M24 48c6.5 0 12-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-8 6.2C6.5 42.6 14.6 48 24 48z" />
    </svg>
  )
}
