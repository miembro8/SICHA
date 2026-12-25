import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { signIn } from '../../services/auth.service'
import Button from '../../components/Button'
import AuthLayout from './AuthLayout'

export default function Login() {
  const [email, setEmail]       = useState('')
  const [password, setPwd]      = useState('')
  const [error, setError]       = useState(null)
  const [busy, setBusy]         = useState(false)
  const nav = useNavigate()
  const loc = useLocation()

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

  return (
    <AuthLayout>
      <form className="auth__card" onSubmit={onSubmit}>
        <h1 className="auth__title">Bienvenido a <span className="serif-accent">SICHA</span></h1>
        <p className="auth__sub">Ingresa con tu correo institucional para continuar.</p>

        <label className="auth__label">Correo institucional</label>
        <input
          type="email"
          required
          autoComplete="username"
          value={email}
          onChange={e => setEmail(e.target.value)}
          placeholder="usuario@uni.pe o usuario@uni.edu.pe"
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
          ¿Primera vez? Tu contraseña está en tu correo institucional.
          Revisa también la carpeta de spam.
        </p>
      </form>
    </AuthLayout>
  )
}
