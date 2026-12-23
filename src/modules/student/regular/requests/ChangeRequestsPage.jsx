import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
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
import { prettyCourseName } from '../../../../shared/courseName'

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
  en_conflicto: 'En conflicto con otra solicitud',
  reemplazada:  'Reemplazada: el docente eligió otro horario',
  sin_respuesta: 'No se aplicó: el docente cerró su horario'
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
      <div className="alert alert--info">
        Para pedir un cambio, ve a <Link to="/regular/horarios">Ciclo regular</Link> y haz clic en el curso
        en la vista semanal. Aquí ves el estado de tus pedidos.
      </div>

      <Card title="Mis pedidos de cambio">
        {mine.length === 0 ? (
          <div className="u-muted" style={{ fontSize: 13 }}>Todavía no has pedido cambios.</div>
        ) : (
          <table className="tbl">
            <thead>
              <tr><th>Curso</th><th>Pedido</th><th>Estado</th><th /></tr>
            </thead>
            <tbody>
              {mine.map(r => (
                <tr key={r.id}>
                  <td>
                    <strong>{prettyCourseName(r.sections?.courses?.name) || r.sections?.courses?.code}</strong>
                    <div className="u-muted" style={{ fontSize: 12 }}>
                      {r.sections?.courses?.code} · Sec. {r.sections?.code}
                      {r.sections?.teacher_name && ` · Docente: ${prettyCourseName(r.sections.teacher_name)}`}
                    </div>
                  </td>
                  <td>
                    {TYPE_LABEL[r.request_type] ?? r.request_type}
                    {r.proposed_day && (r.from_slot
                      ? `: de ${DAY_NAMES[r.from_slot.day - 1]} ${String(r.from_slot.start).slice(0, 5)}–${String(r.from_slot.end).slice(0, 5)}`
                        + ` a ${DAY_NAMES[r.proposed_day - 1]} ${String(r.proposed_start).slice(0, 5)}–${String(r.proposed_end).slice(0, 5)}`
                      : ` → ${DAY_NAMES[r.proposed_day - 1]} ${String(r.proposed_start).slice(0, 5)}–${String(r.proposed_end).slice(0, 5)}`)}
                    {r.details && ` → ${r.details}`}
                    {r.reviewer_comment && (
                      <div className="u-muted" style={{ fontSize: 12 }}>Docente: {r.reviewer_comment}</div>
                    )}
                  </td>
                  <td data-label="Estado">
                    {r.status === 'aprobada' && r.request_type === 'mover_horario'
                      ? (r.is_applied
                          ? 'Aplicado'
                          : <>Aceptado<div className="u-muted" style={{ fontSize: 12 }}>Se verá cuando el docente envíe su horario final</div></>)
                      : (STATUS_LABEL[r.status] ?? r.status)}
                  </td>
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
