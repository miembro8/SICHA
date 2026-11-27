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
    if (isReject && !comment.trim()) {
      setError('El comentario es obligatorio para rechazar')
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
          {isReject ? 'Rechazar propuesta' : 'Aprobar propuesta'}
        </h3>
        <p className="modal__hint">
          {isReject
            ? 'Indica el motivo del rechazo. La propuesta regresará a la fase anterior con tus observaciones.'
            : 'Si lo deseas, puedes dejar un comentario con tu aprobación.'}
        </p>

        <textarea
          className="modal__textarea"
          placeholder={isReject ? 'Motivo del rechazo (obligatorio)' : 'Comentario (opcional)'}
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
            {busy ? 'Procesando…' : isReject ? 'Rechazar' : 'Aprobar'}
          </Button>
        </div>
      </div>
    </div>
  )
}
