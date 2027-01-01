import { shortDate } from './localDate'

const ORDER = ['enviar', 'corregir', 'firmas', 'cerrar']

/* Del formulario a la orden de pago: dónde está y hasta cuándo */
export default function FormSteps({ period, current }) {
  const until = iso => (iso ? `Hasta el ${shortDate(iso)}` : 'Falta la fecha')
  const steps = [
    ['enviar', 'Enviar', until(period.payment_closes_at)],
    ['corregir', 'Corregir', period.payment_corrections_closed_at ? `Cerró el ${shortDate(period.payment_corrections_closed_at)}` : until(period.payment_corrections_close_at)],
    ['firmas', 'Revisar firmas', 'Sin fecha'],
    ['cerrar', 'Cerrar', 'Con tu botón']
  ]
  return (
    <ol className="form-steps">
      {steps.map(([key, name, when], i) => {
        const isDone = i < ORDER.indexOf(current)
        return (
          <li key={key} className={key === current ? 'is-current' : isDone ? 'is-done' : ''} aria-current={key === current ? 'step' : undefined}>
            <strong>{isDone ? '✓' : `${i + 1}.`} {name}</strong><span>{when}</span>
          </li>
        )
      })}
    </ol>
  )
}
