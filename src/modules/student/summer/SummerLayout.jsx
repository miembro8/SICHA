import { useEffect, useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { getActiveSummerPeriod } from '../../../services/summer.service'
import Spinner from '../../../components/Spinner'
import LoadError from '../../../components/LoadError'
import SummerStepper from './SummerStepper'

import Survey from './survey/Survey'
import WaitingEvaluation from './waiting/WaitingEvaluation'
import BuildingSchedules from './schedules/BuildingSchedules'
import SummerPlan from './plan/SummerPlan'
import SecondSurvey from './round2/SecondSurvey'
import FinalCount from './round2/FinalCount'
import { PublishedPayment } from './payment/PaymentSummary'
import PaymentConfirmation from './payment/PaymentConfirmation'

import './summer.css'

// Estados del periodo en la base (academic_periods.state)
const STATE_COMPONENT = {
  sondeo_abierto:          Survey,
  cursos_en_evaluacion:    WaitingEvaluation,
  confirmacion_final:      SecondSurvey,
  sondeo_2_cerrado:        SecondSurvey,       // en modo lectura
  cursos_confirmados:      FinalCount,
  confirmacion_pago:       PaymentConfirmation,
  horarios_en_elaboracion: BuildingSchedules,
  // En verano no se eligen secciones: la matrícula oficial de la UNI las asigna.
  horario_publicado:       props => <div className="plan"><PublishedPayment {...props} /><SummerPlan {...props} mode="guide" /></div>,
  // Ya no se usa: queda por si hay un verano antiguo en ese estado
  cerrado:                 props => <SummerPlan {...props} mode="guide" />
}

const STATE_LABEL = {
  sondeo_abierto:          'sondeo 1 abierto',
  cursos_en_evaluacion:    'cursos en evaluación',
  confirmacion_final:      'sondeo 2',
  sondeo_2_cerrado:        'sondeo 2 cerrado',
  cursos_confirmados:      'plazo para cambiar de curso, falta la confirmación final',
  confirmacion_pago:       'confirmación final y datos para la orden de pago',
  horarios_en_elaboracion: 'horarios en elaboración',
  horario_publicado:       'horario guía publicado, falta tu matrícula en la página de la UNI',
  cerrado:                 'horario guía publicado, falta tu matrícula en la página de la UNI'
}

export default function SummerLayout() {
  const { profile } = useAuth()
  const [period, setPeriod] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load() {
    setBusy(true); setError(null)
    try { setPeriod(await getActiveSummerPeriod()) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  useEffect(() => { load() }, [])

  // Al llegar la fecha, la base cierra el sondeo en menos de un minuto: se vuelve a leer la etapa
  const closesAt = { sondeo_abierto: period?.survey_closes_at, confirmacion_final: period?.confirmation_closes_at,
    confirmacion_pago: period?.payment_closed_at ? null : period?.payment_closes_at }[period?.current_state]
  useEffect(() => {
    if (!closesAt) return
    const wait = new Date(closesAt) - Date.now() + 65_000
    if (wait > 86_400_000) return
    const id = setTimeout(() => { getActiveSummerPeriod().then(setPeriod, () => {}) }, Math.max(wait, 5_000))
    return () => clearTimeout(id)
  }, [closesAt, period?.current_state])

  if (busy) return <Spinner label="Cargando ciclo verano…" />
  if (error) return <LoadError message={error} onRetry={load} />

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
