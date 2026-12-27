import { useEffect, useState } from 'react'
import Button from '../../components/Button'
import { useMaintenance } from '../../context/MaintenanceContext'
import { endMaintenance, getMaintenanceStatus } from '../../services/maintenance.service'
import { fromLocal, shortDate, toLocal } from '../admin/localDate'
import '../approvals/approvals.css'

const DEADLINE = {
  sondeo_abierto: 'El sondeo 1', confirmacion_final: 'El sondeo 2',
  cursos_confirmados: 'El plazo para cambiar de curso', confirmacion_pago: 'La confirmación final'
}
const NOTICE = {
  etapa: 'cambio de etapa', fecha: 'fecha de cierre', cursos: 'cursos abiertos', recordatorio: 'recordatorio de cierre',
  precio: 'precios', docente: 'cambio de docente', horario: 'horarios', precio_final: 'precios definitivos'
}

export default function ResumeDialog({ onClose }) {
  const { refresh } = useMaintenance()
  const [status, setStatus] = useState(null)
  const [closesAt, setClosesAt] = useState('')
  const [send, setSend] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const load = () => getMaintenanceStatus().then(setStatus, e => setError(e.message))
  useEffect(() => { load() }, [])

  const overdue = status?.overdue
  const held = status?.held ?? []

  async function confirm() {
    if (overdue && !(new Date(closesAt) > new Date())) { setError('Elige una fecha de cierre que todavía no haya pasado.'); return }
    setBusy(true); setError(null)
    try {
      await endMaintenance({ sendNotices: send, closesAt: overdue ? fromLocal(closesAt) : null })
      await refresh()
      onClose()
    } catch (e) {
      setError(e.message); setBusy(false)
      load()   // una fecha pudo vencer con esta ventana abierta
    }
  }

  return (
    <div className="modal-overlay" onClick={() => !busy && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="mant-end" onClick={e => e.stopPropagation()}>
        <h3 className="modal__title" id="mant-end">¿Reanudar SICHA?</h3>
        <p className="modal__hint">Estudiantes y secretaría podrán entrar y hacer cambios otra vez. Se avisará por Telegram.</p>

        {!status && !error && <p className="mant-note">Revisando fechas y avisos…</p>}

        {overdue && (
          <>
            <div className="alert alert--warning" style={{ display: 'block' }}>
              {DEADLINE[overdue.state]} de {overdue.period_name} debía cerrar el {shortDate(overdue.closes_at)}, durante
              el mantenimiento. Sigue abierto: elige su nueva fecha de cierre. Si prefieres cerrarlo, cambia
              la etapa en «Periodos y publicación» antes de reanudar.
            </div>
            <label className="form-label mant-label" htmlFor="mant-date">Nueva fecha de cierre</label>
            <input id="mant-date" className="form-input" type="datetime-local" min={toLocal(new Date())} disabled={busy}
              value={closesAt} onChange={e => setClosesAt(e.target.value)} />
            <p className="mant-note">La nueva fecha también se avisa por Telegram.</p>
          </>
        )}

        {held.length > 0 && (
          <label className="mant-check">
            <input type="checkbox" checked={send} disabled={busy} onChange={e => setSend(e.target.checked)} />
            <span>
              Enviar por Telegram {held.length === 1 ? 'el aviso guardado' : `los ${held.length} avisos guardados`} durante
              el mantenimiento: {held.map(t => NOTICE[t] ?? t).join(', ')}
            </span>
          </label>
        )}

        {error && <div className="alert alert--error" style={{ marginTop: 12 }}>{error}</div>}
        <div className="modal__actions">
          <Button variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button disabled={busy || !status} onClick={confirm}>{busy ? 'Reanudando…' : 'Reanudar'}</Button>
        </div>
      </div>
    </div>
  )
}
