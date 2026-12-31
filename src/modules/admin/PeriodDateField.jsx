import { useState } from 'react'
import { updatePeriod } from '../../services/admin.service'
import Button from '../../components/Button'
import { paymentPhase } from '../../shared/paymentPhase'
import { toLocal, fromLocal } from './localDate'

export const isFuture = iso => Boolean(iso) && new Date(iso) > new Date()

// Menos de un día para responder casi siempre es un error al escribir la fecha, y el cierre no se deshace
const DAY = 24 * 60 * 60 * 1000
export const isShortNotice = iso => isFuture(iso) && new Date(iso) - new Date() < DAY
export function timeLeft(iso) {
  const min = Math.max(1, Math.ceil((new Date(iso) - new Date()) / 60000))
  const unit = (n, one, many) => `${n} ${n === 1 ? one : many}`
  return min < 60 ? unit(min, 'minuto', 'minutos') : unit(Math.floor(min / 60), 'hora', 'horas')
}

const ANNOUNCED = 'Los alumnos la ven y reciben un recordatorio. No cierra nada: si pasa, el sondeo sigue abierto hasta que pulses el botón de cerrar.'

const DATES = {
  // Los sondeos no cierran por fecha: solo se anuncia
  survey_closes_at:       { label: 'Fecha anunciada del cierre (opcional)', help: ANNOUNCED },
  confirmation_closes_at: { label: 'Fecha anunciada del cierre (opcional)', help: ANNOUNCED },
  // Un paso a la vez: primero para decidir y después para el formulario
  payment_closes_at:      { label: 'Hasta cuándo deciden los alumnos', help: 'Los alumnos ven esta fecha. Al llegar ya no pueden decidir, pero no se cierra sola: revisas los mínimos y la cierras tú en «Verano: demanda».' }
}
const FORM_DATE = { label: 'Hasta cuándo se envía el formulario', help: 'Los alumnos ven esta fecha. Al llegar no se cierra sola: terminas de revisar las firmas y cierras tú. Cierra también el formulario en Google.' }

/* Una fecha del verano: se escribe y se guarda aparte */
export default function DateField({ p, field, busy, run }) {
  const [value, setValue] = useState(toLocal(p[field]))
  const isForm = field === 'payment_closes_at' && paymentPhase(p) !== 'decidir'
  const { label, help } = isForm ? FORM_DATE : DATES[field]
  return (
    <div className="form-row">
      <label className="form-label" htmlFor={field}>{label}</label>
      <div className="admin__row">
        <input id={field} className="form-input" type="datetime-local" value={value} disabled={busy} onChange={e => setValue(e.target.value)} />
        <Button size="sm" variant="ghost" disabled={busy || value === toLocal(p[field])}
          onClick={() => run(() => updatePeriod(p.id, { [field]: fromLocal(value) }))}>Guardar</Button>
      </div>
      <span className="admin__muted">{help}</span>
      {field === 'payment_closes_at' && isShortNotice(fromLocal(value)) && (
        <div className="alert alert--error" role="alert">
          <strong>Los alumnos tendrían solo {timeLeft(fromLocal(value))} para {isForm ? 'enviar el formulario' : 'decidir'}.</strong>
        </div>
      )}
    </div>
  )
}
