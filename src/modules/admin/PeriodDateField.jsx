import { useState } from 'react'
import { updatePeriod } from '../../services/admin.service'
import Button from '../../components/Button'
import { paymentPhase } from '../../shared/paymentPhase'
import { toLocal, fromLocal, shortDate } from './localDate'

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
  survey_closes_at:       { label: 'Cierre del sondeo 1', help: 'Al llegar la fecha se cierra solo (puede tardar un minuto). Sin fecha, lo cierras tú.' },
  confirmation_closes_at: { label: 'Cierre del sondeo 2', help: 'Al llegar la fecha se cierra solo (puede tardar un minuto). Sin fecha, lo cierras tú.' },
  change_closes_at:       { label: 'Plazo para cambiar de curso', help: 'Solo para los alumnos de un curso que no se abre. Empieza cuando abres el plazo, después de cerrar el sondeo 2: desde ahí y hasta esta fecha pueden pasar a otro o decidir no llevar ninguno. Los alumnos ven esta fecha desde el sondeo 2. Si todos los cursos se abren, no se usa.' },
  // Un paso a la vez: primero para decidir y después para el formulario
  payment_closes_at:      { label: 'Hasta cuándo deciden los alumnos', help: 'Los alumnos ven esta fecha. Al llegar ya no pueden decidir, pero no se cierra sola: revisas los mínimos y la cierras tú en «Verano: demanda».' }
}
const FORM_DATE = { label: 'Hasta cuándo se envía el formulario', help: 'Los alumnos ven esta fecha. Al llegar no se cierra sola: terminas de revisar las firmas y cierras tú. Cierra también el formulario en Google.' }

/* Una fecha del verano: se escribe y se guarda aparte */
export default function DateField({ p, field, busy, run }) {
  const [value, setValue] = useState(toLocal(p[field]))
  const isForm = field === 'payment_closes_at' && paymentPhase(p) !== 'decidir'
  const { label, help } = isForm ? FORM_DATE : DATES[field]
  // El plazo de cambio empieza después del sondeo 2: no puede vencer antes de que cierre
  const tooEarly = field === 'change_closes_at' && value && p.confirmation_closes_at
    && new Date(fromLocal(value)) <= new Date(p.confirmation_closes_at)
  return (
    <div className="form-row">
      <label className="form-label" htmlFor={field}>{label}</label>
      <div className="admin__row">
        <input id={field} className="form-input" type="datetime-local" value={value} disabled={busy} onChange={e => setValue(e.target.value)} />
        <Button size="sm" variant="ghost" disabled={busy || tooEarly || value === toLocal(p[field])}
          onClick={() => run(() => updatePeriod(p.id, { [field]: fromLocal(value) }))}>Guardar</Button>
      </div>
      <span className="admin__muted">{help}</span>
      {tooEarly && (
        <div className="alert alert--error" role="alert">
          Tiene que ser después del cierre del sondeo 2 ({shortDate(p.confirmation_closes_at)}).
        </div>
      )}
      {field === 'payment_closes_at' && isShortNotice(fromLocal(value)) && (
        <div className="alert alert--error" role="alert">
          <strong>Los alumnos tendrían solo {timeLeft(fromLocal(value))} para {isForm ? 'enviar el formulario' : 'decidir'}.</strong>
        </div>
      )}
    </div>
  )
}
