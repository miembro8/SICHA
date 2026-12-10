import { useState } from 'react'
import { Link } from 'react-router-dom'
import { signUp, UNI_DOMAIN } from '../../services/auth.service'
import { SCHOOLS } from '../../services/schools.service'
import Button from '../../components/Button'
import AuthLayout from './AuthLayout'

const CODE_REGEX = /^[0-9]{8}[A-Z]$/

export default function Register() {
  const schools = SCHOOLS
  const schoolsError = null

  const [form, setForm] = useState({
    fullName: '',
    code: '',
    schoolId: '',
    email: '',
    password: ''
  })
  const [error, setError] = useState(null)
  const [busy, setBusy]   = useState(false)
  const [done, setDone]   = useState(false)

  function set(k, v) { setForm(f => ({ ...f, [k]: v })) }

  function validate() {
    if (!form.fullName.trim()) return 'Ingresa tu nombre completo'
    if (!CODE_REGEX.test(form.code.trim().toUpperCase()))
      return 'El código universitario debe tener 8 dígitos seguidos de una letra mayúscula (ej. 20234107K).'
    if (!form.schoolId) return 'Selecciona tu escuela profesional'
    if (!form.email.trim().toLowerCase().endsWith(UNI_DOMAIN))
      return 'Usa tu correo institucional @uni.pe'
    if (form.password.length < 8) return 'La contraseña debe tener al menos 8 caracteres'
    return null
  }

  async function onSubmit(e) {
    e.preventDefault()
    const problem = validate()
    if (problem) { setError(problem); return }
    setBusy(true); setError(null)
    try {
      const data = await signUp({
        email: form.email,
        password: form.password,
        fullName: form.fullName,
        code: form.code,
        schoolCode: form.schoolId
      })
      // Si el proyecto pide confirmar el correo, no hay sesión todavía
      setDone(data?.session ? 'session' : 'confirm')
    } catch (err) {
      setError(err.message ?? 'Error al registrarse')
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <AuthLayout>
        <div className="auth__card">
          <h1 className="auth__title">Cuenta creada</h1>
          <p className="auth__sub">
            {done === 'confirm'
              ? 'Te enviamos un correo para confirmar tu cuenta. Ábrelo y luego inicia sesión.'
              : 'Tu cuenta está lista.'}
          </p>
          <Link to="/login"><Button style={{ width: '100%' }}>Ir a iniciar sesión</Button></Link>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout>
      <form className="auth__card" onSubmit={onSubmit}>
        <h1 className="auth__title">Crear cuenta</h1>
        <p className="auth__sub">
          Usa tu correo institucional @uni.pe. Todas las cuentas empiezan como estudiante; si eres docente o autoridad, el administrador te asignará tu rol.
        </p>

        <label className="auth__label">Nombre completo</label>
        <input
          className="auth__input" required
          value={form.fullName} disabled={busy}
          onChange={e => set('fullName', e.target.value)}
        />

        <label className="auth__label">Código universitario</label>
        <input
          className="auth__input"
          type="text"
          placeholder="20234107K"
          maxLength={9}
          required
          value={form.code}
          onChange={e => set('code', e.target.value.toUpperCase())}
          pattern="[0-9]{8}[A-Z]"
          title="8 dígitos seguidos de una letra mayúscula"
        />

        <label className="auth__label">Escuela profesional</label>
        <select
          className="auth__input" required
          value={form.schoolId}
          disabled={busy}
          onChange={e => set('schoolId', e.target.value)}
        >
          <option value="">Selecciona…</option>
          {schools.map(s => (
            <option key={s.code} value={s.code}>{s.name}</option>
          ))}
        </select>
        {schoolsError && (
          <span style={{ color: 'var(--c-danger)', fontSize: 12 }}>
            {schoolsError}
          </span>
        )}

        <label className="auth__label">Correo institucional</label>
        <input
          className="auth__input" type="email" required
          placeholder="usuario@uni.pe" disabled={busy}
          value={form.email}
          onChange={e => set('email', e.target.value)}
        />

        <label className="auth__label">Contraseña</label>
        <input
          className="auth__input" type="password" required minLength={8}
          disabled={busy}
          value={form.password}
          onChange={e => set('password', e.target.value)}
        />

        {error && <div className="auth__error">{error}</div>}

        <Button type="submit" disabled={busy}>
          {busy ? 'Creando cuenta…' : 'Crear cuenta'}
        </Button>

        <p className="auth__foot">
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </p>
      </form>
    </AuthLayout>
  )
}
