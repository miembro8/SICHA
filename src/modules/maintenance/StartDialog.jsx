import { useState } from 'react'
import Button from '../../components/Button'
import { useMaintenance } from '../../context/MaintenanceContext'
import { startMaintenance } from '../../services/maintenance.service'
import '../approvals/approvals.css'

export default function StartDialog({ onClose }) {
  const { refresh } = useMaintenance()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function confirm() {
    setBusy(true); setError(null)
    try {
      await startMaintenance(message.trim())
      await refresh()
      onClose()
    } catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="mant-start" onClick={e => e.stopPropagation()}>
        <h3 className="modal__title" id="mant-start">¿Poner SICHA en mantenimiento?</h3>
        <p className="modal__hint">
          Estudiantes y secretaría verán «En mantenimiento» y no podrán cambiar nada hasta que la reanudes.
          Tú seguirás trabajando normal. Lo que alguien esté llenando sin guardar se pierde.
        </p>
        <label className="form-label" htmlFor="mant-message">Mensaje para ellos (opcional)</label>
        <textarea id="mant-message" className="modal__textarea" maxLength={200} disabled={busy}
          placeholder="Por ejemplo: Volvemos hoy a las 6 de la tarde."
          value={message} onChange={e => setMessage(e.target.value)} />
        <p className="mant-note">Se avisará por Telegram a todos los suscritos, con tu mensaje.</p>
        {error && <div className="alert alert--error">{error}</div>}
        <div className="modal__actions">
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button disabled={busy} onClick={confirm}>{busy ? 'Pausando…' : 'Sí, poner en mantenimiento'}</Button>
        </div>
      </div>
    </div>
  )
}
