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
import Preenrollment from './preenrollment/Preenrollment'
import OfficialEnrollment from './official/OfficialEnrollment'

import './summer.css'

const STATE_COMPONENT = {
  sondeo_abierto:           Survey,
  sondeo_cerrado:           Survey,           // en modo lectura
  cursos_en_evaluacion:     WaitingEvaluation,
  cursos_confirmados:       ConfirmedCoursesView,
  horarios_en_elaboracion:  BuildingSchedules,
  prematricula_abierta:     Preenrollment,
  prematricula_cerrada:     Preenrollment,    // en modo lectura
  matricula_oficial:        OfficialEnrollment
}

const STATE_TO_PATH = {
  sondeo_abierto:           '/verano/sondeo',
  sondeo_cerrado:           '/verano/sondeo',
  cursos_en_evaluacion:     '/verano/evaluacion',
  cursos_confirmados:       '/verano/confirmados',
  horarios_en_elaboracion:  '/verano/horarios',
  prematricula_abierta:     '/verano/prematricula',
  prematricula_cerrada:     '/verano/prematricula',
  matricula_oficial:        '/verano/matricula'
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
  const path = STATE_TO_PATH[period.current_state]

  return (
    <div className="summer">
      <SummerStepper currentState={period.current_state} />

      {path && (
        <div className="summer__breadcrumb">
          Etapa actual: <strong>{path.split('/').pop()}</strong>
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
