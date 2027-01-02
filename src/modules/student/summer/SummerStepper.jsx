const STEPS = [
  { key: 'survey',       short: '1', label: 'Sondeo 1' },
  { key: 'confirmation', short: '2', label: 'Sondeo 2' },
  { key: 'payment',      short: '3', label: 'Confirmación y pago' },
  { key: 'official',     short: '4', label: 'Matrícula UNI' }
]

// 1.5: el sondeo 2 terminó, pero todavía falta la confirmación final (ningún paso activo)
const STATE_TO_STEP = {
  configuracion:          -1,
  sondeo_abierto:          0,
  cursos_en_evaluacion:    0,
  confirmacion_final:      1,
  sondeo_2_cerrado:        1,
  cursos_confirmados:      1.5,
  horarios_en_elaboracion: 1.5,
  confirmacion_pago:       2,
  horario_publicado:       3,       // con el horario guía publicado, lo que falta es la matrícula en la página de la UNI
  cerrado:                 3
}

export default function SummerStepper({ currentState }) {
  const currentIdx = STATE_TO_STEP[currentState] ?? -1

  return (
    <div className="stepper">
      {STEPS.map((step, i) => {
        const cls =
          i < currentIdx ? 'is-done'
          : i === currentIdx ? 'is-active'
          : 'is-locked'
        return (
          <div key={step.key} className={`stepper__item ${cls}`}>
            <div className="stepper__dot">
              {i < currentIdx ? '✓' : step.short}
            </div>
            <div className="stepper__label">{step.label}</div>
          </div>
        )
      })}
    </div>
  )
}
