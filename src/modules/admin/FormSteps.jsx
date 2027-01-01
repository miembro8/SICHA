import { shortDate } from './localDate'

const ORDER = ['formulario', 'revision', 'cierre']

/* Del formulario a la orden de pago: en qué etapa está */
export default function FormSteps({ period, current }) {
  const steps = [
    ['formulario', 'Formulario', `Hasta el ${shortDate(period.payment_closes_at)}`],
    ['revision', 'Revisión', 'Hasta que la señorita termine'],
    ['cierre', 'Cierre', 'Con tu botón']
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
