import { useEffect, useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { getActiveSummerPeriod } from '../../../services/summer.service'
import Spinner from '../../../components/Spinner'
import SummerStepper from './SummerStepper'

import Survey from './survey/Survey'
import WaitingEvaluation from './waiting/WaitingEvaluation'
import BuildingSchedules from './schedules/BuildingSchedules'
import SummerPlan from './plan/SummerPlan'

import './summer.css'

// Estados del periodo en la base (academic_periods.state)
const STATE_COMPONENT = {
  sondeo_abierto:          Survey,
  sondeo_cerrado:          Survey,             // en modo lectura
  cursos_en_evaluacion:    WaitingEvaluation,
  sugerencias:             props => <SummerPlan {...props} mode="suggest" />,
  confirmacion_final:      props => <SummerPlan {...props} mode="confirm" />,
  cursos_confirmados:      props => <SummerPlan {...props} mode="result" />,
  horarios_en_elaboracion: BuildingSchedules,
  // En verano no se eligen secciones: la matrícula oficial de la UNI las asigna.
  horario_publicado:       props => <SummerPlan {...props} mode="guide" />,
  // Cerrado: el alumno sigue viendo su horario guía y el aviso de la matrícula UNI
  cerrado:                 props => <SummerPlan {...props} mode="guide" />
}

const STATE_LABEL = {
  sondeo_abierto:          'sondeo abierto',
  sondeo_cerrado:          'sondeo cerrado',
  cursos_en_evaluacion:    'cursos en evaluación (los docentes arman el horario)',
  sugerencias:             'sugerencias sobre el horario propuesto',
  confirmacion_final:      'confirmación final',
  cursos_confirmados:      'recuento final: cursos que se abren',
  horarios_en_elaboracion: 'horarios en elaboración',
  horario_publicado:       'horario guía publicado',
  cerrado:                 'matrícula oficial (en el portal de la UNI)'
}

export default function SummerLayout() {
  const { profile } = useAuth()
  const [period, setPeriod] = useState(null)
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    (async () => {
      try { setPeriod(await getActiveSummerPeriod()) }
      finally { setBusy(false) }
    })()
  }, [])

  if (busy) return <Spinner label="Cargando ciclo verano…" />

  if (!period) {
    return (
      <div className="alert alert--info">
        No hay ningún ciclo de verano activo por el momento.
      </div>
    )
  }

  const Current = STATE_COMPONENT[period.current_state]
  const path = STATE_LABEL[period.current_state]

  return (
    <div className="summer">
      <SummerStepper currentState={period.current_state} />

      {path && (
        <div className="summer__breadcrumb">
          Etapa actual: <strong>{path}</strong>
        </div>
      )}

      {Current ? (
        <Current period={period} profile={profile} />
      ) : (
        <div className="alert alert--info">
          El ciclo verano está en preparación. Vuelve más tarde.
        </div>
      )}
    </div>
  )
}
