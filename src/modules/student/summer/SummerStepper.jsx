const STEPS = [
  { key: 'survey',       short: '1', label: 'Sondeo' },
  { key: 'confirmation', short: '2', label: 'Confirmación' },
  { key: 'schedules',    short: '3', label: 'Horarios' },
  { key: 'preenroll',    short: '4', label: 'Prematrícula' },
  { key: 'official',     short: '5', label: 'Matrícula' }
]

const STATE_TO_STEP = {
  configuracion:           -1,
  sondeo_abierto:           0,
  sondeo_cerrado:           0,
  cursos_en_evaluacion:     0,
  cursos_confirmados:       1,
  horarios_en_elaboracion:  1,
  prematricula_abierta:     3,
  prematricula_cerrada:     3,
  matricula_oficial:        4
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
