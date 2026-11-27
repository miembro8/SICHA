import { useState } from 'react'
import { resolveSuggestionGroup } from '../../../services/teacher.service'
import Button from '../../../components/Button'

const TYPE_LABEL = {
  move_time:        'Mover horario',
  change_classroom: 'Cambiar aula',
  change_teacher:   'Cambiar docente',
  other:            'Otra'
}

export default function SuggestionGroupCard({ group, onResolved }) {
  const [busy, setBusy] = useState(false)
  const [comment, setComment] = useState('')
  const [error, setError] = useState(null)

  async function resolve(status) {
    setBusy(true); setError(null)
    try {
      await resolveSuggestionGroup(group.dedupe_hash, status, comment || null)
      onResolved?.()
    } catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  const payloadText = JSON.stringify(group.payload, null, 2)

  return (
    <div className="sug-group">
      <div className="sug-group__head">
        <div>
          <div className="sug-group__course">
            {group.course_code} — {group.course_name}
          </div>
          <div className="sug-group__section">
            Sección {group.section_code} · {group.demand_count} estudiante(s)
          </div>
          <span className="sug-group__type">{TYPE_LABEL[group.type] ?? group.type}</span>
        </div>
        <div className="sug-group__demand">
          {group.demand_count} ×
        </div>
      </div>

      {group.sample_reason && (
        <div className="sug-group__reason">“{group.sample_reason}”</div>
      )}

      {Object.keys(group.payload ?? {}).length > 0 && (
        <div className="sug-group__payload">{payloadText}</div>
      )}

      <textarea
        placeholder="Observación (opcional)"
        value={comment}
        onChange={e => setComment(e.target.value)}
        disabled={busy}
        rows={2}
        style={{
          width: '100%', fontFamily: 'inherit', fontSize: 13,
          padding: 8, borderRadius: 6, border: '1px solid var(--c-border)',
          marginBottom: 8, resize: 'vertical'
        }}
      />

      {error && <div className="alert alert--error">{error}</div>}

      <div className="sug-group__actions">
        <Button variant="primary" size="sm" disabled={busy}
          onClick={() => resolve('accepted')}>
          {busy ? '…' : 'Aceptar'}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy}
          onClick={() => resolve('rejected')}>
          Rechazar
        </Button>
      </div>
    </div>
  )
}
