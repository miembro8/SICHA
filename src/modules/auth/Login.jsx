import { useState } from 'react'
import { Link, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { signIn, signInWithGoogle, googleErrorMessage } from '../../services/auth.service'
import { useAuth } from '../../hooks/useAuth'
import Button from '../../components/Button'
import AuthLayout from './AuthLayout'

export default function Login() {
  const { isAuthenticated, role, loading } = useAuth()
  const [email, setEmail]       = useState('')
  const [password, setPwd]      = useState('')
  const [error, setError]       = useState(googleErrorMessage)
  const [busy, setBusy]         = useState(false)
  const nav = useNavigate()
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

  async function onSubmit(e) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      await signIn({ email, password })
      nav(loc.state?.from?.pathname ?? '/', { replace: true })
    } catch (err) {
      setError(err.message ?? 'Error al iniciar sesión')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div style={{ padding: 40 }}>Cargando…</div>
  // Al volver de Google ya hay sesión
  if (isAuthenticated && role && !busy) return <Navigate to={loc.state?.from?.pathname ?? '/'} replace />

  return (
    <AuthLayout>
      <div className="auth__card">
        <h1 className="auth__title">Bienvenido a <span className="serif-accent">SICHA</span></h1>
        <p className="auth__sub">Entra con tu correo UNI. No necesitas registrarte ni crear otra contraseña.</p>

        {error && <div className="auth__error" role="alert">{error}</div>}

        <Button type="button" disabled={busy} onClick={onGoogle}>
          <span className="auth__google"><GoogleMark /> Entrar con Google</span>
        </Button>
        <p className="auth__foot">Estudiantes: @uni.pe · Docentes: @uni.edu.pe</p>

        <details className="auth__other">
          <summary>Entrar con contraseña</summary>
          <form className="auth__card" onSubmit={onSubmit}>
            <label className="auth__label" htmlFor="login-email">Correo</label>
            <input id="login-email" type="email" required autoComplete="username" className="auth__input"
              value={email} onChange={e => setEmail(e.target.value)} />
            <label className="auth__label" htmlFor="login-password">Contraseña</label>
            <input id="login-password" type="password" required autoComplete="current-password" className="auth__input"
              value={password} onChange={e => setPwd(e.target.value)} />
            <Button type="submit" variant="ghost" disabled={busy}>{busy ? 'Ingresando…' : 'Ingresar'}</Button>
          </form>
        </details>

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
