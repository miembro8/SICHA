import { useEffect, useState } from 'react'
import Button from '../../components/Button'
import { getFormNotices, getTelegramStudents, notifyForm } from '../../services/admin.service'
import ConfirmButton from './ConfirmButton'
import { shortDate } from './localDate'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/* Avisa a unos alumnos sobre su formulario: a todos en la campanita, y por Telegram a quienes lo conectaron.
   kind: 'falta' | 'corregir'. detailOf: student → lo que no coincide, para que lo lea en SICHA */
export default function FormNotice({ period, kind, students, detailOf, saving, run }) {
  const [linked, setLinked] = useState(null)
  const [last, setLast] = useState(null)
  const [sentTo, setSentTo] = useState(null)      // cuántos recibieron el aviso recién enviado
  const load = () => Promise.all([getTelegramStudents(), getFormNotices(period.id)]).then(([s, n]) => { setLinked(s); setLast(n.get(kind) ?? null) })
  useEffect(() => { load().catch(() => {}) }, [period.id, kind])
  // Telegram tarda unos segundos: se consulta hasta que no quede ninguno en camino
  useEffect(() => {
    if (!last?.waiting) return
    const t = setTimeout(() => load().catch(() => {}), 8000)
    return () => clearTimeout(t)
  }, [last])

  const byTelegram = linked ? students.filter(s => linked.has(s.student_id)).length : 0
  const who = plural(students.length, 'alumno', 'alumnos')
  const send = () => run(async () => {
    await notifyForm(period.id, kind, students.map(s => ({ student_id: s.student_id, detail: detailOf?.(s) ?? null })))
    setSentTo(students.length)
    await load()
  })
  return (
    <div className="pay-notice">
      <ConfirmButton variant="ghost" disabled={saving || !linked} label={`Avisar por SICHA a ${who}`} yes="Sí, avisar" onConfirm={send}
        ask={`Les llega a la campanita${byTelegram ? `, y a ${byTelegram} también por Telegram` : ''}.${last ? ` Ya avisaste por Telegram el ${shortDate(last.sent_at)}.` : ''}`} />
      {linked && <p className="admin__muted">Telegram conectado: {byTelegram} de {students.length}.</p>}
      <div role="status">
        {sentTo !== null && <p><strong>✓ Avisado a {plural(sentTo, 'alumno', 'alumnos')} en la campanita.</strong></p>}
        {last && (
          <p className="admin__muted">
            Último aviso por Telegram, {shortDate(last.sent_at)}: {plural(last.delivered, 'llegó', 'llegaron')}
            {last.failed > 0 && `, ${plural(last.failed, 'no llegó', 'no llegaron')}`}{last.waiting > 0 && `, ${last.waiting} en camino`}.
          </p>
        )}
      </div>
    </div>
  )
}
