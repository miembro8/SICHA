import { useEffect, useMemo, useState } from 'react'
import { listUsers, addSecretary } from '../../services/admin.service'
import { prettyPersonName } from '../../shared/personName'
import DataReports from './DataReports'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import './admin.css'

const ROLES = [
  { value: 'student',   label: 'Estudiante' },
  { value: 'secretary', label: 'Secretaría' },
  { value: 'admin',     label: 'Administrador' }
]
const ROLE_LABEL = Object.fromEntries(ROLES.map(r => [r.value, r.label]))

export default function AdminUsers() {
  const [users, setUsers] = useState([])
  const [newSec, setNewSec] = useState({ email: '', fullName: '' })
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')

  async function load() {
    setUsers(await listUsers())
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

  if (busy) return <Spinner label="Cargando usuarios…" />

  return (
    <div className="admin">
      {error && <div className="alert alert--error">{error}</div>}
      {msg && <div className="alert alert--success">{msg}</div>}
      <DataReports onChange={() => load().catch(e => setError(e.message))} />
      <Card title={`Usuarios (${users.length})`}>
        <p className="admin__muted">
          Cada persona entra con Google y recibe su rol según las listas.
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
              <tr><th>Nombre</th><th>Correo</th><th>Código</th><th>Rol</th><th>Estado</th></tr>
            </thead>
            <tbody>
              {filtered.map(u => (
                <tr key={u.id}>
                  <td>{prettyPersonName(u.full_name)}<div className="admin__muted">{u.schools?.code ?? ''}</div></td>
                  <td>{u.email}</td>
                  <td data-label="Código">{u.code ?? '—'}</td>
                  <td>{ROLE_LABEL[u.role] ?? u.role}</td>
                  <td data-label="Estado">{u.is_active ? 'Activo' : 'Desactivado'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Dar acceso a la secretaría">
        <p className="admin__muted">
          Escribe el nombre y el correo UNI de la persona. Podrá entrar con Google y armar los horarios.
          Los docentes no necesitan cuenta.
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
