import { useState } from 'react'
import { Link } from 'react-router-dom'
import { changePassword, hasTemporaryPassword, signOut } from '../../services/auth.service'
import { useAuth } from '../../hooks/useAuth'
import Button from '../../components/Button'
import AuthLayout from './AuthLayout'

const MIN_LENGTH = 8

export default function ChangePassword() {
  const { session } = useAuth()
  const temporary = hasTemporaryPassword(session)
  const email = session.user.email

  const [form, setForm]   = useState({ current: '', next: '', repeat: '' })
  const [show, setShow]   = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy]   = useState(false)
  const [done, setDone]   = useState(false)

  function set(k, v) { setForm(f => ({ ...f, [k]: v })) }

  function validate() {
    if (form.next.length < MIN_LENGTH) return `La contraseña nueva debe tener al menos ${MIN_LENGTH} caracteres.`
    if (form.next === form.current) return 'La contraseña nueva debe ser distinta de la actual.'
    if (form.next !== form.repeat) return 'Las dos contraseñas nuevas no coinciden.'
    return null
  }

  async function onSubmit(e) {
    e.preventDefault()
    const problem = validate()
    if (problem) { setError(problem); return }
    setBusy(true); setError(null)
    try {
      await changePassword({ email, current: form.current, next: form.next })
      setDone(true)
    } catch (err) {
      setError(err.message ?? 'No se pudo cambiar la contraseña')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthLayout>
        <div className="auth__card">
          <h1 className="auth__title">Contraseña cambiada</h1>
          <p className="auth__sub">Desde ahora entra a SICHA con tu contraseña nueva.</p>
          <Link to="/"><Button style={{ width: '100%' }}>Continuar</Button></Link>
        </div>
      </AuthLayout>
    )
  }

  const type = show ? 'text' : 'password'
  return (
    <AuthLayout>
      <form className="auth__card" onSubmit={onSubmit}>
        <h1 className="auth__title">{temporary ? 'Crea tu contraseña' : 'Cambiar contraseña'}</h1>
        <p className="auth__sub">
          {temporary
            ? 'Entraste con la contraseña que te enviamos por correo. Elige una propia para continuar.'
            : 'Escribe tu contraseña actual y luego la nueva.'}
        </p>

        <input type="hidden" autoComplete="username" value={email} readOnly />

        <label className="auth__label" htmlFor="pw-current">
          {temporary ? 'Contraseña que te llegó por correo' : 'Contraseña actual'}
        </label>
        <input id="pw-current" className="auth__input" type={type} required autoComplete="current-password"
          disabled={busy} value={form.current} onChange={e => set('current', e.target.value)} />

        <label className="auth__label" htmlFor="pw-next">Contraseña nueva (mínimo {MIN_LENGTH} caracteres)</label>
        <input id="pw-next" className="auth__input" type={type} required autoComplete="new-password"
          disabled={busy} value={form.next} onChange={e => set('next', e.target.value)} />

        <label className="auth__label" htmlFor="pw-repeat">Repite la contraseña nueva</label>
        <input id="pw-repeat" className="auth__input" type={type} required autoComplete="new-password"
          disabled={busy} value={form.repeat} onChange={e => set('repeat', e.target.value)} />

        <label className="auth__check">
          <input type="checkbox" checked={show} onChange={e => setShow(e.target.checked)} />
          Mostrar contraseñas
        </label>

        {error && <div className="auth__error" role="alert">{error}</div>}

        <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</Button>

        <p className="auth__foot">
          {temporary
            ? <button type="button" className="auth__link" onClick={() => signOut()}>Cerrar sesión</button>
            : <Link to="/">Volver sin cambiarla</Link>}
        </p>
      </form>
    </AuthLayout>
  )
}
