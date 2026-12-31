import { useState } from 'react'
import { updatePeriod } from '../../services/admin.service'
import Button from '../../components/Button'
import { shortDate } from './localDate'

const HOUR = 60
export const MIN_MINUTES = 5          // los mismos límites que en la base
const MAX_MINUTES = 30 * 24 * HOUR
const UNITS = { minutos: 1, horas: HOUR, días: 24 * HOUR }
const OPTIONS = [1, 2, 6, 12, 24].map(h => ({ minutes: h * HOUR, text: h === 1 ? '1 hora' : `${h} horas` }))

/* «Hasta las 17:10» si es hoy; si no, con el día */
function untilText(date) {
  const time = date.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return date.toDateString() === new Date().toDateString() ? `hasta las ${time}` : `hasta el ${shortDate(date)}`
}

/* Cuánto dura el plazo, en vez de una fecha. onChange recibe los minutos, o null si no sirven.
   `from`: desde cuándo se cuenta; sin él, desde ahora. */
export function DurationPicker({ minutes, onChange, from, disabled }) {
  const isOther = Boolean(minutes) && !OPTIONS.some(o => o.minutes === minutes)   // guardada con «Otro tiempo»
  const [custom, setCustom] = useState(isOther)
  const [amount, setAmount] = useState(isOther ? String(minutes) : '')
  const [unit, setUnit] = useState('minutos')

  function setOther(a, u) {
    setAmount(a); setUnit(u)
    const total = Math.round(Number(a) * UNITS[u])
    onChange(total >= MIN_MINUTES && total <= MAX_MINUTES ? total : null)
  }
  return (
    <>
      <div className="duration" role="group" aria-label="Cuánto dura el plazo">
        {OPTIONS.map(o => (
          <button key={o.minutes} type="button" className="duration__option" disabled={disabled}
            aria-pressed={!custom && minutes === o.minutes} onClick={() => { setCustom(false); onChange(o.minutes) }}>{o.text}</button>
        ))}
        <button type="button" className="duration__option" disabled={disabled} aria-pressed={custom}
          onClick={() => { setCustom(true); setOther(amount, unit) }}>Otro tiempo…</button>
      </div>
      {custom && (
        <div className="admin__row">
          <input className="form-input duration__amount" type="number" min="1" inputMode="numeric" aria-label="Cantidad" autoFocus={!isOther}
            value={amount} disabled={disabled} onChange={e => setOther(e.target.value, unit)} />
          <select className="form-select duration__unit" aria-label="Unidad" value={unit} disabled={disabled} onChange={e => setOther(amount, e.target.value)}>
            {Object.keys(UNITS).map(u => <option key={u}>{u}</option>)}
          </select>
        </div>
      )}
      {minutes
        ? <p>Podrán cambiar <strong>{untilText(new Date((from ? new Date(from).getTime() : Date.now()) + minutes * 60_000))}</strong>.</p>
        : <p className="admin__muted">Escribe un tiempo entre {MIN_MINUTES} minutos y 30 días.</p>}
    </>
  )
}

/* «12 horas», «45 minutos» */
export const durationText = m => (m % HOUR ? `${m} minutos` : m === HOUR ? '1 hora' : `${m / HOUR} horas`)

/* Cuánto durará el plazo: se elige antes, porque empieza solo cuando cierra el sondeo 2 */
export function ChangeMinutesField({ p, busy, run }) {
  const [minutes, setMinutes] = useState(p.change_minutes)
  const closes = p.confirmation_closes_at && new Date(p.confirmation_closes_at) > new Date() ? p.confirmation_closes_at : null
  return (
    <div className="form-row">
      <span className="form-label">Cuánto dura el plazo para cambiar de curso</span>
      <DurationPicker minutes={minutes} onChange={setMinutes} from={closes} disabled={busy} />
      <div className="admin__row">
        <Button size="sm" variant="ghost" disabled={busy || !minutes || minutes === p.change_minutes}
          onClick={() => run(() => updatePeriod(p.id, { change_minutes: minutes }))}>Guardar duración</Button>
      </div>
      <span className="admin__muted">
        Empieza solo cuando cierra el sondeo 2, si algún curso elegido no se abre.{closes ? '' : ' La hora de arriba es si cerraras ahora.'}
      </span>
    </div>
  )
}

/* Plazo en curso: darle más tiempo. Una vez cerrado no se abre otra vez */
export function ExtendWindow({ p, busy, run }) {
  const [open, setOpen] = useState(false)
  const [minutes, setMinutes] = useState(HOUR)
  const from = p.change_closes_at

  if (!open) return <Button variant="ghost" disabled={busy} onClick={() => setOpen(true)}>Dar más tiempo</Button>
  return (
    <div className="stage-confirm" role="group" aria-label="Dar más tiempo">
      <strong>¿Cuánto tiempo más?</strong>
      <DurationPicker minutes={minutes} onChange={setMinutes} from={from} disabled={busy} />
      <div className="stage-confirm__actions">
        <Button variant="primary" disabled={busy || !minutes} onClick={() => {
          setOpen(false)
          run(() => updatePeriod(p.id, { change_closes_at: new Date(new Date(from).getTime() + minutes * 60_000).toISOString() }))
        }}>Guardar</Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
      </div>
    </div>
  )
}
