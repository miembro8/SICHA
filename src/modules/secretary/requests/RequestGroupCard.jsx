import { useState } from 'react'
import { resolveRequestGroup } from '../../../services/secretary.service'
import Button from '../../../components/Button'
import CourseTitle from '../../../components/CourseTitle'
import { prettyPersonName } from '../../../shared/personName'

const TYPE_LABEL = {
  mover_horario:   'Cambiar el día u hora',
  cambiar_aula:    'Cambiar el aula',
  cambiar_docente: 'Cambiar el docente',
  otro:            'Otro cambio'
}

function describe(g) {
  if (g.type === 'mover_horario' && g.proposed_day) {
    const to = `${g.proposed_day} ${g.proposed_start}–${g.proposed_end}`
    return g.from_day ? `Pasar de ${g.from_day} ${g.from_start}–${g.from_end} a ${to}` : `Pasar a ${to}`
  }
  return g.details || TYPE_LABEL[g.type] || g.type
}

export default function RequestGroupCard({ group, onResolved }) {
  const [busy, setBusy] = useState(false)
  const [comment, setComment] = useState('')
  const [error, setError] = useState(null)
  const [showReasons, setShowReasons] = useState(false)
  const [confirmReplace, setConfirmReplace] = useState(false)

  async function resolve(status) {
    setBusy(true); setError(null)
    try {
      const r = await resolveRequestGroup(group.dedupe_hash, status, comment || null)
      onResolved?.(r)
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  const suggested = group.rank === 1

  return (
    <div className="sug-group">
      <div className="sug-group__head">
        <div>
          <div className="sug-group__course">
            <CourseTitle name={group.course_name} code={group.course_code} section={group.section_code} />
            {group.teacher_name && <div className="sug-group__section">Docente: {prettyPersonName(group.teacher_name)}</div>}
          </div>
          <div style={{ fontSize: 16, fontWeight: 600, margin: '6px 0' }}>
            {describe(group)}
          </div>
          <span className="sug-group__type">{TYPE_LABEL[group.type] ?? group.type}</span>
          {suggested && group.has_competitors && (
            <span className="sug-group__type" style={{ marginLeft: 6, background: 'var(--c-success)', color: 'var(--c-on-primary)' }}>
              Sugerida: es la más pedida
            </span>
          )}
        </div>
        <div className="sug-group__demand" title="Estudiantes que lo piden">
          {group.demand_count} {group.demand_count === 1 ? 'alumno' : 'alumnos'}
        </div>
      </div>

      {group.has_competitors && !suggested && (
        <div className="alert alert--info" style={{ fontSize: 13 }}>
          Hay otra propuesta para esta sección con más pedidos. Puedes elegir esta si te parece mejor.
        </div>
      )}

      {group.sample_reason && (
        <div className="sug-group__reason">
          “{group.sample_reason}”
          {group.reasons?.length > 1 && (
            <button type="button" className="link-button" style={{ marginLeft: 8, fontSize: 12 }}
              onClick={() => setShowReasons(v => !v)}>
              {showReasons ? 'Ocultar' : `Ver los ${group.reasons.length} motivos`}
            </button>
          )}
        </div>
      )}
      {showReasons && (
        <ul style={{ fontSize: 13, margin: '0 0 8px 18px' }}>
          {group.reasons.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
      )}

      <textarea
        placeholder="Mensaje para los estudiantes (opcional)"
        value={comment}
        onChange={e => setComment(e.target.value)}
        disabled={busy}
        rows={2}
        style={{
          width: '100%', fontFamily: 'inherit', fontSize: 14,
          padding: 8, borderRadius: 6, border: '1px solid var(--c-border)',
          marginBottom: 8, resize: 'vertical'
        }}
      />

      {group.accepted_text && (
        <div className="alert alert--warning" style={{ fontSize: 13 }}>
          Ya se aceptó {group.accepted_text} para esta clase. Si aceptas este, el bloque pasa a
          {' '}{group.proposed_day} {group.proposed_start}–{group.proposed_end} y a los alumnos del pedido anterior
          se les avisa que se reemplazó.
        </div>
      )}

      {error && <div className="alert alert--error">{error}</div>}

      <div className="sug-group__actions">
        {group.accepted_text && !confirmReplace ? (
          <Button variant="primary" disabled={busy} onClick={() => setConfirmReplace(true)}>
            Aceptar este cambio
          </Button>
        ) : group.accepted_text ? (
          <Button variant="primary" disabled={busy} onClick={() => resolve('accepted')}>
            {busy ? '…' : `Sí, cambiar ${group.accepted_text} por este`}
          </Button>
        ) : (
          <Button variant="primary" disabled={busy} onClick={() => resolve('accepted')}>
            {busy ? '…' : 'Aceptar este cambio'}
          </Button>
        )}
        <Button variant="ghost" disabled={busy} onClick={() => resolve('rejected')}>
          No aceptar
        </Button>
      </div>
      {group.type === 'mover_horario' && (
        <div className="u-muted" style={{ fontSize: 12, marginTop: 6 }}>
          Al aceptar, SICHA mueve el bloque en el horario del docente (si no choca con otro curso del mismo ciclo). Luego revisa y envía el horario final.
        </div>
      )}
    </div>
  )
}
