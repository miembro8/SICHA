import { useEffect, useState } from 'react'
import { listPeriods } from '../../services/periods.service'
import {
  createPeriod, activatePeriod, setPeriodState, publishSchedule, updatePeriod
} from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import './admin.css'

const STATES = {
  verano: [
    ['configuracion',           'En configuración'],
    ['sondeo_abierto',          'Sondeo abierto'],
    ['sondeo_cerrado',          'Sondeo cerrado'],
    ['cursos_en_evaluacion',    'Cursos en evaluación'],
    ['cursos_confirmados',      'Cursos confirmados'],
    ['horarios_en_elaboracion', 'Horarios en elaboración'],
    ['horario_publicado',       'Horario publicado'],
    ['cerrado',                 'Cerrado']
  ],
  regular: [
    ['configuracion',           'En configuración'],
    ['horarios_en_elaboracion', 'Horarios en elaboración'],
    ['horario_publicado',       'Horario publicado'],
    ['cerrado',                 'Cerrado']
  ]
}
const STATE_LABEL = Object.fromEntries([...STATES.verano, ...STATES.regular])

// datetime-local <-> ISO
const toLocal = iso => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')
const fromLocal = v => (v ? new Date(v).toISOString() : null)

function PeriodRow({ p, onDone }) {
  const [state, setState] = useState(p.state)
  const [closes, setCloses] = useState(toLocal(p.survey_closes_at))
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

      <div className="admin__grid" style={{ marginTop: 10 }}>
        <div className="form-row">
          <label className="form-label">Cambiar etapa</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <select className="form-select" value={state} onChange={e => setState(e.target.value)} disabled={busy}>
              {(STATES[p.type] ?? STATES.regular).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <Button size="sm" variant="primary" disabled={busy || state === p.state}
              onClick={() => run(() => setPeriodState(p.id, state))}>Aplicar</Button>
          </div>
          <span className="admin__muted">Al abrir o cerrar el sondeo y al publicar, se avisa a los alumnos.</span>
        </div>

        {p.type === 'verano' && (
          <div className="form-row">
            <label className="form-label">Cierre del sondeo</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input className="form-input" type="datetime-local" value={closes}
                onChange={e => setCloses(e.target.value)} disabled={busy} />
              <Button size="sm" variant="ghost" disabled={busy}
                onClick={() => run(() => updatePeriod(p.id, { survey_closes_at: fromLocal(closes) }))}>Guardar</Button>
            </div>
          </div>
        )}

        <div className="form-row">
          <label className="form-label">Publicar horario definitivo</label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input className="form-input" placeholder="Nota (opcional)" value={note}
              onChange={e => setNote(e.target.value)} disabled={busy} />
            <Button size="sm" variant="accent" disabled={busy}
              onClick={() => {
                if (window.confirm(`¿Publicar el horario de ${p.name}? Los alumnos podrán verlo y armar su horario.`)) {
                  run(() => publishSchedule(p.id, note || null))
                }
              }}>Publicar</Button>
          </div>
          <span className="admin__muted">Guarda una copia del horario y pasa el periodo a «Horario publicado».</span>
        </div>
      </div>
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
        {periods.map(p => <PeriodRow key={p.id} p={p} onDone={load} />)}
      </Card>
    </div>
  )
}
