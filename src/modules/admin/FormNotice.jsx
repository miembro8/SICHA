import { useEffect, useState } from 'react'
import { getFormNotices, getTelegramStudents, notifyForm } from '../../services/admin.service'
import ConfirmButton from './ConfirmButton'
import { shortDate } from './localDate'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/* Un solo botón para avisar a todos lo suyo: a quien coincide, que revise sus datos; al resto, que corrija o envíe.
   A la campanita, y por Telegram a quien lo conectó. right: los que todavía no ven sus datos. tellOf: student → lo que no coincide */
export default function FormNotice({ period, odd, notSent, right, tellOf, onShowData, saving, run }) {
  const [linked, setLinked] = useState(null)
  const [last, setLast] = useState(new Map())
  const [done, setDone] = useState([])            // avisos que ya salieron con este Excel: si uno falla, no se repiten los otros
  const load = () => Promise.all([getTelegramStudents(), getFormNotices(period.id)]).then(([s, n]) => { setLinked(s); setLast(n) })
  useEffect(() => { load().catch(() => {}) }, [period.id])
  const notices = [...last.values()]
  const waiting = notices.reduce((n, x) => n + Number(x.waiting), 0)
  // Telegram tarda unos segundos: se consulta hasta que no quede ninguno en camino
  useEffect(() => {
    if (!waiting) return
    const t = setTimeout(() => load().catch(() => {}), 8000)
    return () => clearTimeout(t)
  }, [last])

  const isReady = Boolean(period.payment_corrections_close_at)
  const todo = { corregir: done.includes('corregir') ? [] : odd, falta: done.includes('falta') ? [] : notSent }
  const people = [...todo.corregir, ...todo.falta]
  const total = people.length + right.length
  const byTelegram = linked ? people.filter(s => linked.has(s.student_id)).length : 0
  const send = () => run(async () => {
    if (right.length) await onShowData()
    for (const kind of ['corregir', 'falta']) {
      if (!todo[kind].length) continue
      await notifyForm(period.id, kind, todo[kind].map(s => ({ student_id: s.student_id, detail: kind === 'corregir' ? tellOf(s) : null })))
      setDone(d => [...d, kind])
    }
    await load()
  })
  const sum = key => notices.reduce((n, x) => n + Number(x[key]), 0)
  return (
    <div className="pay-notice">
      {total > 0 && (
        <ConfirmButton disabled={saving || !linked || !isReady} label={total === 1 ? 'Avisar al alumno' : `Avisar a los ${total}`} yes="Sí, avisar" onConfirm={send}
          ask={`A cada uno le llega lo suyo a la campanita${byTelegram ? `, y a ${byTelegram} de los que faltan también por Telegram` : ''}.`} />
      )}
      <div role="status">
        {done.length > 0 && people.length === 0 && (
          <p><strong>✓ Ya avisaste a los que faltan.</strong> <button type="button" className="admin__discard" onClick={() => setDone([])}>Avisar otra vez</button></p>
        )}
        {notices.length > 0 && (
          <p className="admin__muted">
            Último aviso por Telegram, {shortDate(notices.map(x => x.sent_at).sort().at(-1))}: {plural(sum('delivered'), 'llegó', 'llegaron')}
            {sum('failed') > 0 && `, ${plural(sum('failed'), 'no llegó', 'no llegaron')}`}{waiting > 0 && `, ${waiting} en camino`}.
          </p>
        )}
      </div>
    </div>
  )
}
