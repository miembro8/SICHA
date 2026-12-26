import { useEffect, useMemo, useState } from 'react'
import {
  listUsers, setUserRole, setUserActive, addSecretary
} from '../../services/admin.service'
import { getSchools } from '../../services/schools.service'
import { useAuth } from '../../hooks/useAuth'
import { prettyPersonName } from '../../shared/personName'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import './admin.css'

const ROLES = [
  { value: 'student',   label: 'Estudiante' },
  { value: 'secretary', label: 'Secretaría' },
  { value: 'admin',     label: 'Administrador' }
]
// «Docente» ya no se asigna: solo queda en cuentas de antes del 26 dic, que no pueden hacer nada
const ROLE_LABEL = { ...Object.fromEntries(ROLES.map(r => [r.value, r.label])), teacher: 'Docente (sin acceso)' }

export default function AdminUsers() {
  const { profile } = useAuth()
  const [users, setUsers] = useState([])
  const [schools, setSchools] = useState([])
  const [newSec, setNewSec] = useState({ email: '', fullName: '' })
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [editing, setEditing] = useState(null) // { id, role, schoolId }

  async function load() {
    const [u, s] = await Promise.all([listUsers(), getSchools()])
    setUsers(u); setSchools(s)
  }

  useEffect(() => {
    (async () => {
      try { await load() } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
  }, [])

  const filtered = useMemo(() => users.filter(u => {
    if (roleFilter && u.role !== roleFilter) return false
    if (!q.trim()) return true
    const t = q.trim().toLowerCase()
    return [u.full_name, u.email, u.code].some(x => (x ?? '').toLowerCase().includes(t))
  }), [users, q, roleFilter])

  async function run(fn, okMsg) {
    setError(null); setMsg(null)
    try { await fn(); await load(); setMsg(okMsg); return true } catch (e) { setError(e.message); return false }
  }

  function startEdit(u) {
    setEditing({ id: u.id, role: u.role === 'teacher' ? 'secretary' : u.role, schoolId: u.school_id ?? '' })
  }

  async function saveEdit() {
    const e = editing
    await run(() => setUserRole(e.id, e.role, e.schoolId || null), 'Rol actualizado')
    setEditing(null)
  }

  if (busy) return <Spinner label="Cargando usuarios…" />

  return (
    <div className="admin">
      {error && <div className="alert alert--error">{error}</div>}
      {msg && <div className="alert alert--success">{msg}</div>}
      <Card title={`Usuarios (${users.length})`}>
        <p className="admin__muted">
          Cada persona entra con Google y recibe su rol según las listas. Aquí puedes cambiarlo a estudiante, secretaría o
          administrador. Al estudiante puedes ponerle su escuela.
        </p>
        <div className="admin__toolbar">
          <input className="form-input" placeholder="Buscar por nombre, correo o código"
            value={q} onChange={e => setQ(e.target.value)} />
          <select className="form-select" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
            <option value="">Todos los roles</option>
            {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div className="admin__table">
          <table className="tbl">
            <thead>
              <tr><th>Nombre</th><th>Correo</th><th>Código</th><th>Rol</th><th>Estado</th><th /></tr>
            </thead>
            <tbody>
              {filtered.map(u => (
                <tr key={u.id}>
                  <td>{prettyPersonName(u.full_name)}<div className="admin__muted">{u.schools?.code ?? ''}</div></td>
                  <td>{u.email}</td>
                  <td data-label="Código">{u.code ?? '—'}</td>
                  <td>
                    {editing?.id === u.id ? (
                      <div style={{ display: 'grid', gap: 4 }}>
                        <select className="form-select" value={editing.role}
                          onChange={e => setEditing({ ...editing, role: e.target.value })}>
                          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                        {editing.role === 'student' && (
                          <select className="form-select" value={editing.schoolId}
                            onChange={e => setEditing({ ...editing, schoolId: e.target.value })}>
                            <option value="">Escuela…</option>
                            {schools.map(s => <option key={s.id} value={s.id}>{s.code}</option>)}
                          </select>
                        )}
                      </div>
                    ) : (ROLE_LABEL[u.role] ?? u.role)}
                  </td>
                  <td data-label="Estado">{u.is_active ? 'Activo' : 'Desactivado'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {editing?.id === u.id ? (
                      <>
                        <Button size="sm" variant="primary" onClick={saveEdit}>Guardar</Button>{' '}
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                      </>
                    ) : (
                      <>
                        <Button size="sm" variant="ghost" onClick={() => startEdit(u)}>Cambiar rol</Button>{' '}
                        {u.id !== profile?.id && (
                          <Button size="sm" variant="ghost"
                            onClick={() => run(() => setUserActive(u.id, !u.is_active), u.is_active ? 'Usuario desactivado' : 'Usuario activado')}>
                            {u.is_active ? 'Desactivar' : 'Activar'}
                          </Button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Dar acceso a la secretaría">
        <p className="admin__muted">
          Escribe el nombre y el correo UNI de la persona. Podrá entrar con Google y armar los horarios.
          Los docentes no necesitan cuenta. Si la persona ya aparece arriba, usa «Cambiar rol».
        </p>
        <form className="admin__toolbar" onSubmit={async e => {
          e.preventDefault()
          if (await run(() => addSecretary(newSec), `${newSec.email.trim()} ya puede entrar como secretaría`)) setNewSec({ email: '', fullName: '' })
        }}>
          <input className="form-input" aria-label="Nombre completo" placeholder="Nombre completo" required value={newSec.fullName}
            onChange={e => setNewSec({ ...newSec, fullName: e.target.value })} />
          <input className="form-input" type="email" aria-label="Correo UNI" placeholder="correo@uni.edu.pe" required value={newSec.email}
            onChange={e => setNewSec({ ...newSec, email: e.target.value })} />
          <Button type="submit" variant="primary">Dar acceso</Button>
        </form>
      </Card>
    </div>
  )
}
