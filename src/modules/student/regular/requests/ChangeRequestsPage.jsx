import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { getMyRegularSections } from '../../../../services/schedules.service'
import {
  getMyChangeRequests, submitChangeRequest, withdrawChangeRequest
} from '../../../../services/regular.service'
import { DAY_NAMES } from '../../../../shared/schedule/days'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'
import '../regular.css'

const TYPES = [
  { value: 'mover_horario',   label: 'Cambiar el día u hora' },
  { value: 'cambiar_aula',    label: 'Cambiar el aula' },
  { value: 'cambiar_docente', label: 'Cambiar el docente' },
  { value: 'otro',            label: 'Otro cambio' }
]
const TYPE_LABEL = Object.fromEntries(TYPES.map(t => [t.value, t.label]))

const STATUS_LABEL = {
  pendiente:    'Pendiente',
  en_revision:  'En revisión',
  aprobada:     'Aprobada',
  rechazada:    'Rechazada',
  en_conflicto: 'En conflicto con otra solicitud'
}

const OPEN_STATES = ['horarios_en_elaboracion', 'horario_publicado']

export default function ChangeRequestsPage() {
  const { period } = useOutletContext()
  const [sections, setSections] = useState([])
  const [mine, setMine]         = useState([])
  const [busy, setBusy]         = useState(true)
  const [sending, setSending]   = useState(false)
  const [error, setError]       = useState(null)
  const [result, setResult]     = useState(null)
  const [form, setForm] = useState({
    sectionId: '', type: 'mover_horario', day: 'Lunes', start: '08:00', end: '10:00', reason: '', details: ''
  })

  const isOpen = OPEN_STATES.includes(period.current_state)
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  async function load() {
    const [secs, reqs] = await Promise.all([
      getMyRegularSections(period.id),
      getMyChangeRequests(period.id)
    ])
    setSections(secs)
    setMine(reqs)
  }

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try { await load() }
      catch (e) { if (mounted) setError(e.message) }
      finally { if (mounted) setBusy(false) }
    })()
    return () => { mounted = false }
  }, [period.id])

  const selected = useMemo(
    () => sections.find(s => s.section_id === form.sectionId),
    [sections, form.sectionId]
  )

  async function onSubmit(e) {
    e.preventDefault()
    setError(null); setResult(null)
    if (!form.sectionId) return setError('Elige el curso y la sección')
    if (!form.reason.trim()) return setError('Cuéntanos por qué necesitas el cambio')
    if (form.type === 'mover_horario' && form.start >= form.end)
      return setError('La hora de fin debe ser mayor que la de inicio')
    setSending(true)
    try {
      const r = await submitChangeRequest({
        sectionId: form.sectionId,
        type: form.type,
        reason: form.reason,
        day:   form.type === 'mover_horario' ? form.day : null,
        start: form.type === 'mover_horario' ? form.start : null,
        end:   form.type === 'mover_horario' ? form.end : null,
        details: form.details
      })
      setResult(r)
      setForm(f => ({ ...f, reason: '', details: '' }))
      await load()
    } catch (e2) { setError(e2.message) }
    finally { setSending(false) }
  }

  async function onWithdraw(id) {
    setError(null)
    try { await withdrawChangeRequest(id); await load() }
    catch (e) { setError(e.message) }
  }

  if (busy) return <Spinner label="Cargando…" />

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Card title="Pedir un cambio de horario">
        {!isOpen ? (
          <div className="alert alert--info">
            En esta etapa no se reciben solicitudes de cambio.
          </div>
        ) : sections.length === 0 ? (
          <EmptyState icon="🗓️" title="Aún no hay secciones en este periodo" />
        ) : (
          <form onSubmit={onSubmit} style={{ display: 'grid', gap: 12 }}>
            <p className="u-muted" style={{ fontSize: 13, margin: 0 }}>
              Tu pedido llega al docente del curso. Si otros compañeros piden lo mismo,
              se suman y el docente ve cuántos lo necesitan.
            </p>

            <div className="form-row">
              <label className="form-label">Curso y sección</label>
              <select className="form-select" value={form.sectionId}
                onChange={e => set('sectionId', e.target.value)} disabled={sending}>
                <option value="">Selecciona…</option>
                {[...new Set(sections.map(s => s.cycle ?? 0))].sort((a, b) => a - b).map(c => (
                  <optgroup key={c} label={c ? `Ciclo ${c}` : 'Sin ciclo'}>
                    {sections.filter(s => (s.cycle ?? 0) === c).map(s => (
                      <option key={s.section_id} value={s.section_id}>
                        {s.course_code} — {s.course_name} · Sección {s.section_code}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {selected && (
                <span className="u-muted" style={{ fontSize: 12 }}>
                  Horario actual: {selected.slots.map(sl =>
                    `${sl.day_of_week} ${sl.start_time}–${sl.end_time}${sl.classroom_name ? ` (${sl.classroom_name})` : ''}`
                  ).join(' · ') || 'sin bloques'}
                </span>
              )}
            </div>

            <div className="form-row">
              <label className="form-label">¿Qué quieres cambiar?</label>
              <select className="form-select" value={form.type}
                onChange={e => set('type', e.target.value)} disabled={sending}>
                {TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </div>

            {form.type === 'mover_horario' && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div className="form-row">
                  <label className="form-label">Nuevo día</label>
                  <select className="form-select" value={form.day}
                    onChange={e => set('day', e.target.value)} disabled={sending}>
                    {DAY_NAMES.slice(0, 6).map(d => <option key={d}>{d}</option>)}
                  </select>
                </div>
                <div className="form-row">
                  <label className="form-label">Desde</label>
                  <input className="form-input" type="time" value={form.start}
                    onChange={e => set('start', e.target.value)} disabled={sending} />
                </div>
                <div className="form-row">
                  <label className="form-label">Hasta</label>
                  <input className="form-input" type="time" value={form.end}
                    onChange={e => set('end', e.target.value)} disabled={sending} />
                </div>
              </div>
            )}

            {form.type !== 'mover_horario' && (
              <div className="form-row">
                <label className="form-label">Detalle del cambio</label>
                <input className="form-input" value={form.details}
                  placeholder="Ej.: aula más grande, laboratorio…"
                  onChange={e => set('details', e.target.value)} disabled={sending} />
              </div>
            )}

            <div className="form-row">
              <label className="form-label">¿Por qué lo necesitas?</label>
              <textarea className="form-input" rows={3} value={form.reason}
                onChange={e => set('reason', e.target.value)} disabled={sending} />
            </div>

            {error && <div className="alert alert--error">{error}</div>}
            {result && (
              <div className="alert alert--success">
                Solicitud enviada. {result.supporters > 1
                  ? `Ya son ${result.supporters} estudiantes pidiendo este mismo cambio.`
                  : 'Eres el primero en pedir este cambio.'}
                {(result.conflicts ?? []).length > 0 && (
                  <div style={{ marginTop: 6 }}>
                    Ojo: en ese horario ya hay otra clase en la misma aula o con el mismo docente.
                    El docente lo tendrá en cuenta.
                  </div>
                )}
              </div>
            )}

            <Button type="submit" variant="primary" disabled={sending}>
              {sending ? 'Enviando…' : 'Enviar solicitud'}
            </Button>
          </form>
        )}
      </Card>

      <Card title="Mis solicitudes">
        {mine.length === 0 ? (
          <div className="u-muted" style={{ fontSize: 13 }}>Todavía no has enviado solicitudes.</div>
        ) : (
          <table className="tbl">
            <thead>
              <tr><th>Curso</th><th>Pedido</th><th>Estado</th><th /></tr>
            </thead>
            <tbody>
              {mine.map(r => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.sections?.courses?.code}</strong> · Sec. {r.sections?.code}
                  </td>
                  <td>
                    {TYPE_LABEL[r.request_type] ?? r.request_type}
                    {r.proposed_day && ` → ${DAY_NAMES[r.proposed_day - 1]} ${String(r.proposed_start).slice(0, 5)}–${String(r.proposed_end).slice(0, 5)}`}
                    {r.details && ` → ${r.details}`}
                    {r.reviewer_comment && (
                      <div className="u-muted" style={{ fontSize: 12 }}>Docente: {r.reviewer_comment}</div>
                    )}
                  </td>
                  <td>{STATUS_LABEL[r.status] ?? r.status}</td>
                  <td>
                    {r.status === 'pendiente' && (
                      <Button variant="ghost" size="sm" onClick={() => onWithdraw(r.id)}>Retirar</Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
