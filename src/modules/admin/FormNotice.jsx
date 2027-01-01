import { useEffect, useState } from 'react'
import { getFormNotices, getTelegramStudents, remindForm } from '../../services/admin.service'
import ConfirmButton from './ConfirmButton'
import { CopyButton, nameList } from './Emails'
import { shortDate } from './localDate'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/* Recuerda enviar el formulario: a la campanita de todos, y por Telegram a quien lo conectó */
export default function FormNotice({ period, students, saving, run }) {
  const [linked, setLinked] = useState(null)
  const [last, setLast] = useState(null)
  const [sentTo, setSentTo] = useState(null)      // cuántos recibieron el aviso recién enviado
  const load = () => Promise.all([getTelegramStudents(), getFormNotices(period.id)]).then(([s, n]) => { setLinked(s); setLast(n.get('falta') ?? null) })
  useEffect(() => { load().catch(() => {}) }, [period.id])
  // Telegram tarda unos segundos: se consulta hasta que no quede ninguno en camino
  useEffect(() => {
    if (!last?.waiting) return
    const t = setTimeout(() => load().catch(() => {}), 8000)
    return () => clearTimeout(t)
  }, [last])

  const byTelegram = linked ? students.filter(s => linked.has(s.student_id)).length : 0
  const send = () => run(async () => {
    await remindForm(period.id, students.map(s => s.student_id))
    setSentTo(students.length)
    await load()
  })
  return (
    <div className="pay-notice">
      <div className="pay-copies">
        <ConfirmButton disabled={saving || !linked} label={`Avisar a ${students.length === 1 ? 'quien falta' : `los ${students.length} que faltan`}`} yes="Sí, avisar" onConfirm={send}
          ask={`Les llega a la campanita${byTelegram ? `, y a ${byTelegram} también por Telegram` : ''}, con la fecha de cierre.`} />
        <CopyButton text={nameList(students)} label="Copiar lista para WhatsApp" />
      </div>
      <div role="status">
        {sentTo !== null && <p><strong>✓ Avisado a {plural(sentTo, 'alumno', 'alumnos')}.</strong></p>}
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
