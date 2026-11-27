import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { signUp } from '../../services/auth.service'
import { getSchools } from '../../services/schools.service'
import Button from '../../components/Button'
import './auth.css'

export default function Register() {
  const [schools, setSchools] = useState([])
  const [schoolsError, setSchoolsError] = useState(null)

  const [form, setForm] = useState({
    fullName: '',
    code: '',
    schoolId: '',
    email: '',
    password: ''
  })
  const [error, setError] = useState(null)
  const [busy, setBusy]   = useState(false)
  const nav = useNavigate()

  useEffect(() => {
    (async () => {
      try { setSchools(await getSchools()) }
      catch (e) { setSchoolsError(e.message) }
    })()
  }, [])

  function set(k, v) { setForm(f => ({ ...f, [k]: v })) }

  function validate() {
    if (!form.fullName.trim())     return 'Ingresa tu nombre completo'
    if (!/^\d{8}$/.test(form.code.trim()))
      return 'El código universitario debe tener 8 dígitos'
    if (!form.schoolId)            return 'Selecciona tu escuela profesional'
    if (!form.email.includes('@')) return 'Ingresa un correo válido'
    if (form.password.length < 8)  return 'La contraseña debe tener al menos 8 caracteres'
    return null
  }

  const CODE_REGEX = /^[0-9]{8}[A-Z]$/
  async function onSubmit(e) {
      e.preventDefault()
      setBusy(true); setError(null)
    
      try {
        // Solo los estudiantes tienen código universitario
        if (form.role === 'student') {
          const code = form.code.trim().toUpperCase()
          if (!CODE_REGEX.test(code)) {
            throw new Error(
              'El código universitario debe tener 8 dígitos seguidos de una letra mayúscula (ej. 20234107K).'
            )
          }
        }
    
        await signUp({
          email: form.email,
          password: form.password,
          fullName: form.fullName,
          code: form.code,
          role: 'student',
          schoolId: form.schoolId
        })
        nav('/login', { replace: true })
      } catch (err) {
        setError(err.message ?? 'Error al registrarse')
      } finally {
        setBusy(false)
      }
    }

  return (
    <div className="auth">
      <form className="auth__card" onSubmit={onSubmit}>
        <h1 className="auth__title">Registro de estudiante</h1>
        <p className="auth__sub">
          Solo para estudiantes UNI. Usa tu correo institucional y código universitario.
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
          disabled={busy || schools.length === 0}
          onChange={e => set('schoolId', e.target.value)}
        >
          <option value="">Selecciona…</option>
          {schools.map(s => (
            <option key={s.id} value={s.id}>{s.name}</option>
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
    </div>
  )
}
