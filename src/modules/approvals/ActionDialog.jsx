import { useState } from 'react'
import Button from '../../components/Button'

export default function ActionDialog({ open, mode, onClose, onConfirm }) {
  const [comment, setComment] = useState('')
  const [busy, setBusy]       = useState(false)
  const [error, setError]     = useState(null)

  if (!open) return null

  const isReject = mode === 'reject'

  async function confirm() {
    setError(null)
    if (!comment.trim()) {
      setError(isReject ? 'Indica el motivo del rechazo' : 'Indica qué hay que corregir')
      return
    }
    setBusy(true)
    try {
      await onConfirm(comment.trim() || null)
      setComment('')
      onClose()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  function cancel() {
    if (busy) return
    setComment('')
    setError(null)
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={cancel}>
      <div className="modal" onClick={e => e.stopPropagation()}>
        <h3 className="modal__title">
          {isReject ? 'Rechazar horario' : 'Devolver a la secretaría'}
        </h3>
        <p className="modal__hint">
          {isReject
            ? 'El horario queda rechazado y no se podrá volver a enviar. Indica el motivo.'
            : 'El horario vuelve a borrador para que la secretaría lo corrija y lo envíe de nuevo.'}
        </p>

        <textarea
          className="modal__textarea"
          placeholder={isReject ? 'Motivo del rechazo (obligatorio)' : 'Qué debe corregir (obligatorio)'}
          value={comment}
          onChange={e => setComment(e.target.value)}
          disabled={busy}
        />

        {error && <div className="alert alert--error" style={{ marginTop: 12 }}>{error}</div>}

        <div className="modal__actions">
          <Button variant="ghost" onClick={cancel} disabled={busy}>
            Cancelar
          </Button>
          <Button
            variant={isReject ? 'danger' : 'primary'}
            onClick={confirm}
            disabled={busy}
          >
            {busy ? 'Procesando…' : isReject ? 'Rechazar' : 'Devolver'}
          </Button>
        </div>
      </div>
    </div>
  )
}
