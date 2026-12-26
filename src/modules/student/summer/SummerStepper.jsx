const STEPS = [
  { key: 'survey',       short: '1', label: 'Sondeo 1' },
  { key: 'confirmation', short: '2', label: 'Sondeo 2' },
  { key: 'guide',        short: '3', label: 'Horario guía' },
  { key: 'official',     short: '↗', label: 'Matrícula UNI' }
]

// 1.5: el sondeo 2 terminó, pero el horario guía todavía no se publica (ningún paso activo)
const STATE_TO_STEP = {
  configuracion:          -1,
  sondeo_abierto:          0,
  cursos_en_evaluacion:    0,
  confirmacion_final:      1,
  sondeo_2_cerrado:        1,
  cursos_confirmados:      1.5,
  horarios_en_elaboracion: 1.5,
  horario_publicado:       3,       // el horario guía ya está; falta la matrícula en la página de la UNI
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
