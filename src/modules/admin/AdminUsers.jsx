import { useEffect, useMemo, useState } from 'react'
import {
  listUsers, setUserRole, setUserActive, listDepartments, listTeacherNames, linkTeacherName
} from '../../services/admin.service'
import { getSchools } from '../../services/schools.service'
import { useAuth } from '../../hooks/useAuth'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import './admin.css'

const ROLES = [
  { value: 'student',   label: 'Estudiante' },
  { value: 'teacher',   label: 'Docente' },
  { value: 'dept_head', label: 'Jefe de departamento' },
  { value: 'director',  label: 'Director de escuela' },
  { value: 'dean',      label: 'Decano' },
  { value: 'admin',     label: 'Administrador' }
]
const ROLE_LABEL = Object.fromEntries(ROLES.map(r => [r.value, r.label]))

export default function AdminUsers() {
  const { profile } = useAuth()
  const [users, setUsers] = useState([])
  const [schools, setSchools] = useState([])
  const [depts, setDepts] = useState([])
  const [names, setNames] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [editing, setEditing] = useState(null) // { id, role, schoolId, departmentId }

  async function load() {
    const [u, s, d, n] = await Promise.all([listUsers(), getSchools(), listDepartments(), listTeacherNames()])
    setUsers(u); setSchools(s); setDepts(d); setNames(n)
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
    try { await fn(); await load(); setMsg(okMsg) } catch (e) { setError(e.message) }
  }

  function startEdit(u) {
    setEditing({ id: u.id, role: u.role, schoolId: u.school_id ?? '', departmentId: u.department_id ?? '' })
  }

  async function saveEdit() {
    const e = editing
    await run(() => setUserRole(e.id, e.role, e.schoolId || null, e.departmentId || null), 'Rol actualizado')
    setEditing(null)
  }

  if (busy) return <Spinner label="Cargando usuarios…" />

  const teachers = users.filter(u => ['teacher', 'dept_head', 'director', 'dean'].includes(u.role))

  return (
    <div className="admin">
      <Card title={`Usuarios (${users.length})`}>
        <p className="admin__muted">
          Todos se registran como estudiantes. Aquí les das su rol. Un jefe de departamento
          necesita un departamento y un director necesita su escuela.
        </p>
        <div className="admin__toolbar">
          <input className="form-input" placeholder="Buscar por nombre, correo o código"
            value={q} onChange={e => setQ(e.target.value)} />
          <select className="form-select" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
            <option value="">Todos los roles</option>
            {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        {error && <div className="alert alert--error">{error}</div>}
        {msg && <div className="alert alert--success">{msg}</div>}

        <div className="admin__table">
          <table className="tbl">
            <thead>
              <tr><th>Nombre</th><th>Correo</th><th>Código</th><th>Rol</th><th>Estado</th><th /></tr>
            </thead>
            <tbody>
              {filtered.map(u => (
                <tr key={u.id}>
                  <td>{u.full_name}<div className="admin__muted">{u.schools?.code ?? ''}</div></td>
                  <td>{u.email}</td>
                  <td>{u.code ?? '—'}</td>
                  <td>
                    {editing?.id === u.id ? (
                      <div style={{ display: 'grid', gap: 4 }}>
                        <select className="form-select" value={editing.role}
                          onChange={e => setEditing({ ...editing, role: e.target.value })}>
                          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                        {['director', 'student', 'teacher'].includes(editing.role) && (
                          <select className="form-select" value={editing.schoolId}
                            onChange={e => setEditing({ ...editing, schoolId: e.target.value })}>
                            <option value="">Escuela…</option>
                            {schools.map(s => <option key={s.id} value={s.id}>{s.code}</option>)}
                          </select>
                        )}
                        {['dept_head', 'teacher'].includes(editing.role) && (
                          <select className="form-select" value={editing.departmentId}
                            onChange={e => setEditing({ ...editing, departmentId: e.target.value })}>
                            <option value="">Departamento…</option>
                            {depts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                          </select>
                        )}
                      </div>
                    ) : (ROLE_LABEL[u.role] ?? u.role)}
                  </td>
                  <td>{u.is_active ? 'Activo' : 'Desactivado'}</td>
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

      <Card title="Vincular docentes con sus cursos">
        <p className="admin__muted">
          Los horarios traen el nombre del docente como texto. Une cada nombre con la cuenta del docente
          para que vea sus cursos, reciba solicitudes y pueda proponer su horario.
        </p>
        <div className="admin__table">
          <table className="tbl">
            <thead><tr><th>Nombre en el horario</th><th>Cuenta vinculada</th></tr></thead>
            <tbody>
              {names.map(n => (
                <tr key={n.teacher_name}>
                  <td>{n.teacher_name}</td>
                  <td>
                    <select className="form-select" value={n.teacher_id ?? ''}
                      onChange={e => e.target.value && run(
                        () => linkTeacherName(n.teacher_name, e.target.value),
                        `${n.teacher_name} vinculado`)}>
                      <option value="">Sin vincular</option>
                      {teachers.map(t => (
                        <option key={t.id} value={t.id}>{t.full_name} ({t.email})</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
