import { useEffect, useRef, useState } from 'react'
import { getHistory } from '../../services/admin.service'
import { prettyPersonName } from '../../shared/personName'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import { HISTORY_AREAS, TABLE_LABEL, ACTION_LABEL, fieldText } from './historyText'
import { shortDate } from './localDate'
import './admin.css'

const ROLES = { student: 'Estudiante', secretary: 'Secretaría', teacher: 'Docente', admin: 'Administrador' }
const SHOWN = 6

// Las horas de la disponibilidad ya salen en el nombre del registro
const fieldsOf = it => it.fields.filter(f => f.field !== 'slots')

function Items({ items }) {
  // Seguidos y de la misma tabla van bajo un solo título
  const groups = []
  for (const it of items) {
    const last = groups[groups.length - 1]
    if (last?.table === it.table) last.items.push(it)
    else groups.push({ table: it.table, items: [it] })
  }
  return groups.map((g, i) => (
    <div key={i}>
      <h4>{TABLE_LABEL[g.table] ?? g.table}</h4>
      <ul>
        {g.items.map((it, j) => (
          <li key={j}>
            {ACTION_LABEL[it.action]}: {it.label ?? 'un registro que ya no existe'}
            {fieldsOf(it).length > 0 && <span className="admin__muted"> ({fieldsOf(it).map(f => fieldText(it.table, f)).join('; ')})</span>}
          </li>
        ))}
      </ul>
    </div>
  ))
}

function Entry({ entry }) {
  const rest = entry.items.slice(SHOWN)
  const hidden = entry.total - entry.items.length
  const name = entry.actor_name ? prettyPersonName(entry.actor_name) : entry.actor_id ? 'Cuenta borrada' : 'Sistema'
  return (
    <li className="history__entry">
      <div className="history__who">
        <strong>{name}</strong>
        <span className="admin__muted">
          {entry.actor_id
            ? [ROLES[entry.actor_role] ?? 'Cuenta borrada', entry.actor_code].filter(Boolean).join(' · ')
            : 'Automático o hecho desde la base de datos'}
        </span>
        <time className="admin__muted" dateTime={entry.at}>{shortDate(entry.at)}</time>
      </div>
      {entry.items.length === 0 && <p className="admin__muted">Volvió a guardar sin cambiar nada.</p>}
      <Items items={entry.items.slice(0, SHOWN)} />
      {rest.length > 0 && (
        <details>
          <summary>Ver {rest.length + hidden} más</summary>
          <Items items={rest} />
          {hidden > 0 && <p className="admin__muted">Y {hidden} cambios más en la misma operación.</p>}
        </details>
      )}
    </li>
  )
}

export default function AdminHistory() {
  const [role, setRole] = useState('')
  const [area, setArea] = useState('')
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [entries, setEntries] = useState([])
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const request = useRef(0)   // si cambia el filtro mientras carga, se ignora la respuesta anterior

  async function load(before = null) {
    const id = ++request.current
    setBusy(true); setError(null)
    try {
      const tables = HISTORY_AREAS.find(a => a.value === area)?.tables ?? null
      const page = await getHistory({ before, role, search, tables })
      if (id !== request.current) return
      setEntries(prev => (before ? [...prev, ...page.entries] : page.entries))
      setMore(page.more)
    } catch (e) {
      if (id === request.current) setError(e.message)
    } finally {
      if (id === request.current) setBusy(false)
    }
  }

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 400)
    return () => clearTimeout(t)
  }, [text])

  useEffect(() => { load() }, [role, area, search])

  return (
    <div className="admin">
      <Card title="Quién cambió qué y cuándo">
        <p className="admin__muted">Lo más reciente va primero. Solo lo ves tú y nadie puede editarlo.</p>
        <div className="admin__toolbar">
          <input className="form-input" type="search" aria-label="Buscar persona" placeholder="Nombre, código o correo"
            value={text} onChange={e => setText(e.target.value)} />
          <select className="form-select" aria-label="Quién hizo el cambio" value={role} onChange={e => setRole(e.target.value)}>
            <option value="">Todas las personas</option>
            <option value="student">Estudiantes</option>
            <option value="secretary">Secretaría</option>
            <option value="teacher">Docentes (antes)</option>
            <option value="admin">Administrador</option>
            <option value="sistema">Sistema</option>
          </select>
          <select className="form-select" aria-label="Tema" value={area} onChange={e => setArea(e.target.value)}>
            <option value="">Todos los temas</option>
            {HISTORY_AREAS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
          </select>
        </div>

        {error && <div className="alert alert--error">{error}</div>}
        {busy && entries.length === 0 ? <Spinner label="Cargando historial…" />
          : !error && entries.length === 0 ? <EmptyState icon="🕘" title="No hay cambios con esos filtros" />
          : (
            <ul className="history" aria-busy={busy}>
              {entries.map(e => <Entry key={`${e.at}-${e.actor_id}`} entry={e} />)}
            </ul>
          )}
        {more && (
          <div className="history__more">
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => load(entries[entries.length - 1].at)}>
              {busy ? 'Cargando…' : 'Ver más antiguos'}
            </Button>
          </div>
        )}
      </Card>
    </div>
  )
}
