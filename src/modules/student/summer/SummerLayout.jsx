import { useEffect, useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { getActiveSummerPeriod } from '../../../services/summer.service'
import Spinner from '../../../components/Spinner'
import SummerStepper from './SummerStepper'

import Survey from './survey/Survey'
import WaitingEvaluation from './waiting/WaitingEvaluation'
import ConfirmedCoursesView from './courses/ConfirmedCoursesView'
import BuildingSchedules from './schedules/BuildingSchedules'
import SchedulePage from '../schedules/SchedulePage'
import OfficialEnrollment from './official/OfficialEnrollment'

import './summer.css'

// Estados del periodo en la base (academic_periods.state)
const STATE_COMPONENT = {
  sondeo_abierto:          Survey,
  sondeo_cerrado:          Survey,             // en modo lectura
  cursos_en_evaluacion:    WaitingEvaluation,
  cursos_confirmados:      ConfirmedCoursesView,
  horarios_en_elaboracion: BuildingSchedules,
  horario_publicado:       PublishedSchedule,  // el alumno arma y guarda su horario
  cerrado:                 OfficialEnrollment
}

const STATE_LABEL = {
  sondeo_abierto:          'sondeo abierto',
  sondeo_cerrado:          'sondeo cerrado',
  cursos_en_evaluacion:    'cursos en evaluación',
  cursos_confirmados:      'cursos confirmados',
  horarios_en_elaboracion: 'horarios en elaboración',
  horario_publicado:       'horario publicado',
  cerrado:                 'matrícula oficial'
}

function PublishedSchedule({ period }) {
  return <SchedulePage periodId={period.id} />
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
