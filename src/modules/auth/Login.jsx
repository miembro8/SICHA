import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { signIn } from '../../services/auth.service'
import Button from '../../components/Button'
import AuthLayout from './AuthLayout'

// Dominio interno para autoridades (docentes, jefes, directores, decanos).
// No es un correo real; Supabase lo usa como identificador.
const AUTHORITY_DOMAIN = 'docente.uni.edu.pe'

export default function Login() {
  const [userOrEmail, setUserOrEmail] = useState('')
  const [password, setPwd]            = useState('')
  const [error, setError]             = useState(null)
  const [busy, setBusy]               = useState(false)
  const nav = useNavigate()
  const loc = useLocation()

  function resolveEmail(input) {
    const trimmed = input.trim().toLowerCase()
    if (trimmed.includes('@')) return trimmed
    return `${trimmed}@${AUTHORITY_DOMAIN}`
  }

  async function onSubmit(e) {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      const email = resolveEmail(userOrEmail)
      await signIn({ email, password })
      nav(loc.state?.from?.pathname ?? '/', { replace: true })
    } catch (err) {
      setError(err.message ?? 'Error al iniciar sesión')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout>
      <form className="auth__card" onSubmit={onSubmit}>
        <h1 className="auth__title">Bienvenido a <span className="serif-accent">SICHA</span></h1>
        <p className="auth__sub">Ingresa con tu correo institucional para continuar.</p>

        <label className="auth__label">Usuario o correo</label>
        <input
          type="text"
          required
          autoComplete="username"
          value={userOrEmail}
          onChange={e => setUserOrEmail(e.target.value)}
          placeholder="usuario@uni.pe o jperez"
          className="auth__input"
        />

        <label className="auth__label">Contraseña</label>
        <input
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={e => setPwd(e.target.value)}
          className="auth__input"
        />

        {error && <div className="auth__error">{error}</div>}

        <Button type="submit" disabled={busy}>
          {busy ? 'Ingresando…' : 'Ingresar'}
        </Button>

        <p className="auth__foot">
          ¿Eres estudiante y no tienes cuenta?{' '}
          <Link to="/registro">Regístrate aquí</Link>
        </p>
      </form>
    </AuthLayout>
  )
}
