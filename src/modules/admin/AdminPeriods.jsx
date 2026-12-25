import { useEffect, useState } from 'react'
import { listPeriods } from '../../services/periods.service'
import {
  createPeriod, activatePeriod, setPeriodState, publishSchedule, updatePeriod, getPublishReadiness
} from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import SummerPeriod from './SummerPeriod'
import { summerStageName } from './summerStages'
import { toLocal, fromLocal } from './localDate'
import './admin.css'

const STATES = [
  ['configuracion',           'En configuración'],
  ['horarios_en_elaboracion', 'Horarios en elaboración'],
  ['horario_publicado',       'Horario publicado']
]
// Helfer, 23 dic: en el regular no hay «Cerrado»; el alumno siempre puede editar su horario.
// Solo se muestra si un periodo antiguo ya está en ese estado (p. ej. 2026-1).
const REGULAR_LABEL = { ...Object.fromEntries(STATES), cerrado: 'Cerrado' }
const stateLabel = p => (p.type === 'verano' ? summerStageName(p.state) : REGULAR_LABEL[p.state] ?? p.state)

const sections = n => (n === 1 ? 'sección' : 'secciones')

/* Controles del ciclo regular activo */
function RegularPeriod({ p, busy, run }) {
  const [state, setState] = useState(p.state)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [readiness, setReadiness] = useState(null)
  const [enrollAt, setEnrollAt] = useState(toLocal(p.enrollment_opens_at))
  const [enrollUrl, setEnrollUrl] = useState(p.enrollment_url ?? '')
  const [note, setNote] = useState('')

  return (
    <div className="admin__period-grid" style={{ marginTop: 10 }}>
      <div className="form-row">
        <label className="form-label">Cambiar etapa</label>
        <div className="admin__row">
          <select className="form-select" value={state} onChange={e => setState(e.target.value)} disabled={busy}>
            {[...STATES, ...(p.state === 'cerrado' ? [['cerrado', 'Cerrado']] : [])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <Button size="sm" variant="primary" disabled={busy || state === p.state}
            onClick={() => run(() => setPeriodState(p.id, state))}>Aplicar</Button>
        </div>
        <span className="admin__muted">
          Al abrir o cerrar el sondeo y al publicar, se avisa a los alumnos.
        </span>
      </div>

      <div className="form-row">
        <label className="form-label">Matrícula oficial UNI: fecha y enlace</label>
        <div className="admin__row">
          <input className="form-input" type="datetime-local" value={enrollAt}
            onChange={e => setEnrollAt(e.target.value)} disabled={busy} />
        </div>
        <div className="admin__row" style={{ marginTop: 6 }}>
          <input className="form-input" placeholder="https://matricula-alumno.uni.edu.pe/login" value={enrollUrl}
            onChange={e => setEnrollUrl(e.target.value)} disabled={busy} />
          <Button size="sm" variant="ghost" disabled={busy}
            onClick={() => run(() => updatePeriod(p.id, {
              enrollment_opens_at: fromLocal(enrollAt), enrollment_url: enrollUrl.trim() || null
            }))}>Guardar</Button>
        </div>
        <span className="admin__muted">Los alumnos lo ven en «Tu horario final y matrícula» cuando publiques el horario, con un botón a la página oficial.</span>
      </div>
      <div className="form-row">
        <label className="form-label">Publicar horario definitivo</label>
        <div className="admin__row">
          <input className="form-input" placeholder="Nota (opcional)" value={note}
            onChange={e => setNote(e.target.value)} disabled={busy} />
          {!confirmPublish ? (
            <Button size="sm" variant="accent" disabled={busy} onClick={() => {
              setConfirmPublish(true); setReadiness(null)
              getPublishReadiness(p.id).then(setReadiness).catch(() => setReadiness({ pending: [], unlinked: 0 }))
            }}>Publicar</Button>
          ) : (
            <>
              <Button size="sm" variant="accent" disabled={busy}
                onClick={() => { setConfirmPublish(false); run(() => publishSchedule(p.id, note || null)) }}>
                {readiness?.pending?.length ? 'Publicar igual' : 'Sí, publicar'}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmPublish(false)}>Cancelar</Button>
            </>
          )}
        </div>
        {confirmPublish && !readiness && <span className="admin__muted">Revisando qué docentes ya enviaron…</span>}
        {confirmPublish && readiness && (
          readiness.pending.length > 0 ? (
            <div className="alert alert--warning" style={{ marginTop: 6, display: 'block' }}>
              Faltan {readiness.pending.length} {readiness.pending.length === 1 ? 'docente' : 'docentes'} por enviar su horario final:
              <ul style={{ margin: '4px 0 4px 18px' }}>
                {readiness.pending.map(t => (
                  <li key={t.teacher_id}>
                    {t.teacher_name} · {t.sections} {sections(t.sections)}
                    {t.has_draft ? ' (tiene un borrador sin enviar)' : ' (no ha empezado)'}
                  </li>
                ))}
              </ul>
              <div>Si publicas ahora, sus cursos salen con el horario que tienen hoy. Se avisará a los alumnos.</div>
            </div>
          ) : (
            <span className="admin__muted">Todos los docentes vinculados ya enviaron su horario. ¿Publicar el horario de {p.name}? Se avisará a los alumnos.</span>
          )
        )}
        {confirmPublish && readiness?.unlinked > 0 && (
          <span className="admin__muted">
            Además hay {readiness.unlinked} {sections(readiness.unlinked)} sin cuenta de docente vinculada; salen con el horario que tienen hoy.
          </span>
        )}
        <span className="admin__muted">Guarda una copia del horario y pasa el periodo a «Horario publicado».</span>
      </div>
    </div>
  )
}

function PeriodRow({ p, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function run(fn) {
    setBusy(true); setError(null)
    try { await fn(); await onDone() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <div className="prop-card" style={{ display: 'block' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div>
          <strong>{p.name}</strong> <span className="admin__muted">({p.code} · {p.type})</span>{' '}
          <span className={`admin__state ${p.is_active ? 'is-active' : ''}`}>
            {p.is_active ? 'Activo' : 'Inactivo'}
          </span>
          {/* El verano activo muestra su etapa en su propio panel */}
          {!(p.is_active && p.type === 'verano') && <div className="admin__muted">Estado: <strong>{stateLabel(p)}</strong></div>}
        </div>
        {!p.is_active && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => activatePeriod(p))}>
            Activar este periodo
          </Button>
        )}
      </div>

      {!p.is_active && (
        <div className="admin__muted" style={{ marginTop: 6 }}>
          Periodo inactivo: solo se puede editar el periodo activo. Actívalo si necesitas cambiar algo.
        </div>
      )}
      {/* La clave reinicia los campos cuando cambia la etapa */}
      {p.is_active && (p.type === 'verano'
        ? <SummerPeriod key={p.state} p={p} busy={busy} run={run} />
        : <RegularPeriod p={p} busy={busy} run={run} />)}
      {error && <div className="alert alert--error" style={{ marginTop: 8 }}>{error}</div>}
    </div>
  )
}

export default function AdminPeriods() {
  const [periods, setPeriods] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const [form, setForm] = useState({ code: '', type: 'verano', name: '', closes: '' })

  async function load() { setPeriods(await listPeriods()) }

  useEffect(() => {
    (async () => { try { await load() } catch (e) { setError(e.message) } finally { setBusy(false) } })()
  }, [])

  async function onCreate(e) {
    e.preventDefault(); setError(null)
    try {
      if (!form.code.trim() || !form.name.trim()) throw new Error('Completa el código y el nombre')
      await createPeriod({ code: form.code, type: form.type, name: form.name, surveyClosesAt: fromLocal(form.closes) })
      setForm({ code: '', type: 'verano', name: '', closes: '' })
      await load()
    } catch (e2) { setError(e2.message) }
  }

  if (busy) return <Spinner label="Cargando periodos…" />

  return (
    <div className="admin">
      <Card title="Periodos">
        {[...periods].sort((a, b) => Number(b.is_active) - Number(a.is_active)).map(p => <PeriodRow key={p.id} p={p} onDone={load} />)}
      </Card>

      <Card title="Nuevo periodo">
        <form onSubmit={onCreate} className="admin__grid">
          <div className="form-row">
            <label className="form-label">Código</label>
            <input className="form-input" placeholder="2026-3 (verano) o 2027-1" value={form.code}
              onChange={e => setForm({ ...form, code: e.target.value })} />
          </div>
          <div className="form-row">
            <label className="form-label">Tipo</label>
            <select className="form-select" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>
              <option value="verano">Verano</option>
              <option value="regular">Regular</option>
            </select>
          </div>
          <div className="form-row">
            <label className="form-label">Nombre</label>
            <input className="form-input" placeholder="Ciclo de verano 2026-3" value={form.name}
              onChange={e => setForm({ ...form, name: e.target.value })} />
          </div>
          {form.type === 'verano' && (
            <div className="form-row">
              <label className="form-label">Cierre del sondeo 1</label>
              <input className="form-input" type="datetime-local" value={form.closes}
                onChange={e => setForm({ ...form, closes: e.target.value })} />
            </div>
          )}
          <div className="form-row" style={{ alignSelf: 'end' }}>
            <Button type="submit" variant="primary">Crear periodo</Button>
          </div>
        </form>
        {error && <div className="alert alert--error">{error}</div>}
      </Card>
    </div>
  )
}
