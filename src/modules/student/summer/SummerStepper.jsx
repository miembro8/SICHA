const STEPS = [
  { key: 'survey',       short: '1', label: 'Sondeo' },
  { key: 'suggest',      short: '2', label: 'Sugerencias' },
  { key: 'confirmation', short: '3', label: 'Confirmación final' },
  { key: 'guide',        short: '4', label: 'Horario guía' },
  { key: 'official',     short: '↗', label: 'Matrícula UNI' }
]

const STATE_TO_STEP = {
  configuracion:          -1,
  sondeo_abierto:          0,
  sondeo_cerrado:          0,
  cursos_en_evaluacion:    0,
  sugerencias:             1,
  confirmacion_final:      2,
  cursos_confirmados:      3,
  horarios_en_elaboracion: 3,
  horario_publicado:       3,
  cerrado:                 4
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
