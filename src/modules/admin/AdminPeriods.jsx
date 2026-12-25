import { useEffect, useState } from 'react'
import { listPeriods } from '../../services/periods.service'
import {
  createPeriod, activatePeriod, setPeriodState, publishSchedule, updatePeriod, getPublishReadiness
} from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import FinalDecision from './FinalDecision'
import './admin.css'

// En verano no se habla de secciones: las designa la facultad
const sectionWord = (p, n) => (p.type === 'verano' ? (n === 1 ? 'grupo' : 'grupos') : n === 1 ? 'sección' : 'secciones')

const STATES = {
  verano: [
    ['configuracion',           'En configuración'],
    ['sondeo_abierto',          'Sondeo 1 abierto'],
    ['sondeo_cerrado',          'Sondeo 1 cerrado'],
    ['cursos_en_evaluacion',    'Cursos en evaluación (docentes arman y comparten)'],
    ['confirmacion_final',      'Sondeo 2 abierto'],
    ['sondeo_2_cerrado',        'Sondeo 2 cerrado'],
    ['cursos_confirmados',      'Decisión final de cursos y horario final'],
    ['horario_publicado',       'Horario guía publicado'],
    ['cerrado',                 'Cerrado']
  ],
  regular: [
    ['configuracion',           'En configuración'],
    ['horarios_en_elaboracion', 'Horarios en elaboración'],
    ['horario_publicado',       'Horario publicado']
  ]
}
// Helfer, 23 dic: en el regular no hay «Cerrado»; el alumno siempre puede editar su horario.
// Solo se muestra si un periodo antiguo ya está en ese estado (p. ej. 2026-1).
const STATE_LABEL = Object.fromEntries([...STATES.verano, ...STATES.regular])

const STATE_HELP = {
  cursos_en_evaluacion: 'Abre los cursos y asigna docentes en «Verano: demanda». Cada docente arma su horario y lo comparte.',
  confirmacion_final: 'Los alumnos deciden de nuevo con la misma lista del sondeo 1; también quien no votó antes. Si un curso sin abrir llega al mínimo, te avisamos para que decidas. No hace falta tener cursos abiertos: puedes abrirlos durante esta etapa, cuando el docente te confirme. El docente, el horario y el precio aparecen a medida que salen. Antes de cerrarlo deben estar publicados los horarios de los cursos que se abren.',
  sondeo_2_cerrado: 'Los alumnos ya no pueden cambiar su decisión. Los docentes que faltan todavía pueden compartir su horario. Qué cursos se abren lo decides tú en la etapa siguiente.',
  cursos_confirmados: 'Se abren solo los cursos que abriste con docente, que tienen horario y que llegan al mínimo (cuentan los «sí o sí» y los opcionales). Los alumnos de los demás pueden pasar a otro hasta el «Plazo para cambiar de curso». Luego cada docente envía su horario final y tú publicas el horario guía, después de ese plazo.'
}

const CLOSE_HELP = 'Al llegar la fecha, el sondeo se cierra solo (puede tardar un minuto). Sin fecha, se cierra cuando cambias la etapa.'

// datetime-local <-> ISO
const toLocal = iso => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
const fromLocal = v => (v ? new Date(v).toISOString() : null)

function PeriodRow({ p, onDone }) {
  const [state, setState] = useState(p.state)
  const [closes, setCloses] = useState(toLocal(p.survey_closes_at))
  const [confCloses, setConfCloses] = useState(toLocal(p.confirmation_closes_at))
  const [changeCloses, setChangeCloses] = useState(toLocal(p.change_closes_at))
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [readiness, setReadiness] = useState(null)
  const [enrollAt, setEnrollAt] = useState(toLocal(p.enrollment_opens_at))
  const [enrollUrl, setEnrollUrl] = useState(p.enrollment_url ?? '')
  const [finalReady, setFinalReady] = useState(false)
  const isFinal = p.type === 'verano' && ['confirmacion_final', 'sondeo_2_cerrado'].includes(p.state) && state === 'cursos_confirmados'
  const [note, setNote] = useState('')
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
          <div className="admin__muted">Estado: <strong>{STATE_LABEL[p.state] ?? p.state}</strong></div>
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
      {p.is_active && (<>
      <div className="admin__period-grid" style={{ marginTop: 10 }}>
        <div className="form-row">
          <label className="form-label">Cambiar etapa</label>
          <div className="admin__row">
            <select className="form-select" value={state} onChange={e => setState(e.target.value)} disabled={busy}>
              {[...(STATES[p.type] ?? STATES.regular), ...(p.type !== 'verano' && p.state === 'cerrado' ? [['cerrado', 'Cerrado']] : [])].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <Button size="sm" variant="primary" disabled={busy || state === p.state || (isFinal && !finalReady)}
              onClick={() => run(() => setPeriodState(p.id, state))}>{isFinal ? 'Aplicar decisión final' : 'Aplicar'}</Button>
          </div>
          <span className="admin__muted">
            {STATE_HELP[state] ?? 'Al abrir o cerrar el sondeo y al publicar, se avisa a los alumnos.'}
          </span>
          {isFinal && <FinalDecision period={p} onReady={setFinalReady} />}
          {(() => {
            const until = p.type === 'verano' && p.state === 'sondeo_abierto' ? p.survey_closes_at : p.state === 'confirmacion_final' ? p.confirmation_closes_at : p.state === 'cursos_confirmados' ? p.change_closes_at : null
            if (!until || state === p.state || new Date(until) <= new Date()) return null
            return (
              <div className="alert alert--warning" style={{ marginTop: 6 }}>
                Esta etapa cierra el {new Date(until).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}
                Si aplicas el cambio ahora, termina antes de esa hora.
              </div>
            )
          })()}
        </div>

        {p.type === 'verano' && (
          <div className="form-row">
            <label className="form-label">Cierre del sondeo 1</label>
            <div className="admin__row">
              <input className="form-input" type="datetime-local" value={closes}
                onChange={e => setCloses(e.target.value)} disabled={busy} />
              <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => run(() => updatePeriod(p.id, { survey_closes_at: fromLocal(closes) }))}>Guardar</Button>
            </div>
            <span className="admin__muted">{CLOSE_HELP}</span>
          </div>
        )}
        {p.type === 'verano' && (
          <div className="form-row">
            <label className="form-label">Cierre del sondeo 2</label>
            <div className="admin__row">
              <input className="form-input" type="datetime-local" value={confCloses}
                onChange={e => setConfCloses(e.target.value)} disabled={busy} />
              <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => run(() => updatePeriod(p.id, { confirmation_closes_at: fromLocal(confCloses) }))}>Guardar</Button>
            </div>
            <span className="admin__muted">{CLOSE_HELP}</span>
          </div>
        )}

        {p.type === 'verano' && (
          <div className="form-row">
            <label className="form-label">Plazo para cambiar de curso</label>
            <div className="admin__row">
              <input className="form-input" type="datetime-local" value={changeCloses}
                onChange={e => setChangeCloses(e.target.value)} disabled={busy} />
              <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => run(() => updatePeriod(p.id, { change_closes_at: fromLocal(changeCloses) }))}>Guardar</Button>
            </div>
            <span className="admin__muted">
              Solo para los alumnos de un curso que al final no se abre: pueden pasar a otro que sí se abre, o decidir no llevar ninguno, hasta esta fecha.
              Tú eliges cuánto dura. Ponla antes de aplicar la decisión final.
            </span>
          </div>
        )}

        {p.type === 'verano' && (
          <div className="form-row">
            <label className="form-label">Adelantar cursos</label>
            <div className="admin__row">
              <span className={`admin__state ${p.allow_advance ? 'is-active' : ''}`}>
                {p.allow_advance ? 'Habilitado' : 'Deshabilitado'}
              </span>
              <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => run(() => updatePeriod(p.id, { allow_advance: !p.allow_advance }))}>
                {p.allow_advance ? 'Deshabilitar' : 'Habilitar'}
              </Button>
            </div>
            <span className="admin__muted">
              {p.allow_advance
                ? 'En el sondeo, cada alumno ve cursos hasta un ciclo más que su ciclo relativo actual. Si lo deshabilitas, los cursos ya elegidos se conservan.'
                : 'En el sondeo, cada alumno ve cursos solo hasta su ciclo relativo actual.'}
            </span>
          </div>
        )}

        {(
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
            <span className="admin__muted">{p.type === 'verano'
              ? 'Los alumnos lo ven junto a su horario guía, con un botón a la página oficial.'
              : 'Los alumnos lo ven en «Tu horario final y matrícula» cuando publiques el horario, con un botón a la página oficial.'}</span>
          </div>
        )}
        <div className="form-row">
          <label className="form-label">{p.type === 'verano' ? 'Publicar horario guía' : 'Publicar horario definitivo'}</label>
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
                      {t.teacher_name} · {t.sections} {sectionWord(p, t.sections)}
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
          {confirmPublish && p.state === 'cursos_confirmados' && p.change_closes_at && new Date(p.change_closes_at) > new Date() && (
            <div className="alert alert--warning" style={{ marginTop: 6 }}>
              El plazo para cambiar de curso sigue abierto. Si publicas ahora, termina antes de tiempo.
            </div>
          )}
          {confirmPublish && readiness?.unlinked > 0 && (
            <span className="admin__muted">
              Además hay {readiness.unlinked} {sectionWord(p, readiness.unlinked)} sin cuenta de docente vinculada; salen con el horario que tienen hoy.
            </span>
          )}
          <span className="admin__muted">Guarda una copia del horario y pasa el periodo a «Horario publicado».</span>
        </div>
      </div>
      </>)}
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
              <label className="form-label">Cierre del sondeo</label>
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

      <Card title="Periodos">
        {[...periods].sort((a, b) => Number(b.is_active) - Number(a.is_active)).map(p => <PeriodRow key={p.id} p={p} onDone={load} />)}
      </Card>
    </div>
  )
}
