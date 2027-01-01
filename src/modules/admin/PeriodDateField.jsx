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

const DATES = {
  survey_closes_at:       { label: 'Fecha de cierre del sondeo 1 (opcional)', help: 'Los alumnos la ven y reciben un recordatorio. A esa hora se cierra solo. Sin fecha, lo cierras tú con el botón.' },
  confirmation_closes_at: { label: 'Fecha de cierre del sondeo 2 (opcional)', help: 'Los alumnos la ven y reciben un recordatorio. A esa hora se cierra solo, si a los cursos que se abren no les falta docente, horario ni precio. Si falta algo, sigue abierto y te avisamos.' },
  // Un paso a la vez: primero para decidir y después para el formulario
  payment_closes_at:      { label: 'Hasta cuándo confirman o descartan sus cursos', help: 'Es para todos los alumnos con un curso que se abre. Al llegar se cierra sola: sale quien no respondió y se cierran los cursos bajo su mínimo que no tienen carta.' }
}
const FORM_DATE = { label: 'Hasta cuándo se envía el formulario', help: 'Los alumnos ven esta fecha y reciben un recordatorio. Después solo pueden corregir.' }
const CORRECTIONS_DATE = { label: 'Hasta cuándo se corrige', help: 'Última oportunidad para quien tiene un error o no lo envió. Después sale de la lista y baja la demanda.' }

/* Una fecha del verano: se escribe y se guarda aparte */
export default function DateField({ p, field, busy, run }) {
  const [value, setValue] = useState(toLocal(p[field]))
  const isForm = field === 'payment_closes_at' && paymentPhase(p) !== 'decidir'
  const { label, help } = field === 'payment_corrections_close_at' ? CORRECTIONS_DATE : isForm ? FORM_DATE : DATES[field]
  const isChanged = value !== toLocal(p[field])
  const isOver = isChanged && Boolean(value) && !isFuture(fromLocal(value))
  // La corrección va después del envío
  const isMixed = !isOver && isChanged && Boolean(value) && ({
    payment_corrections_close_at: Boolean(p.payment_closes_at) && fromLocal(value) <= new Date(p.payment_closes_at).toISOString(),
    payment_closes_at: isForm && Boolean(p.payment_corrections_close_at) && fromLocal(value) >= new Date(p.payment_corrections_close_at).toISOString()
  }[field] ?? false)
  return (
    <div className="form-row">
      <label className="form-label" htmlFor={field}>{label}</label>
      <div className="admin__row">
        <input id={field} className="form-input" type="datetime-local" value={value} disabled={busy} onChange={e => setValue(e.target.value)} />
        <Button size="sm" variant="ghost" disabled={busy || !isChanged || isOver || isMixed || (field === 'payment_corrections_close_at' && !value)}
          onClick={() => run(() => updatePeriod(p.id, { [field]: fromLocal(value) }))}>Guardar</Button>
      </div>
      {isOver && <span className="admin__muted" role="alert"><strong>Esa hora ya pasó. Elige una futura.</strong></span>}
      {isMixed && <span className="admin__muted" role="alert"><strong>La fecha para corregir tiene que ser después de la fecha para enviar.</strong></span>}
      <span className="admin__muted">{help}</span>
      {field.startsWith('payment_') && isShortNotice(fromLocal(value)) && (
        <div className="alert alert--error" role="alert">
          <strong>Los alumnos tendrían solo {timeLeft(fromLocal(value))} para {field === 'payment_corrections_close_at' ? 'corregir' : isForm ? 'enviar el formulario' : 'decidir'}.</strong>
        </div>
      )}
    </div>
  )
}
