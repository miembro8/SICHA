import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../hooks/useAuth'
import { getActiveSummerPeriod } from '../../../services/summer.service'
import Spinner from '../../../components/Spinner'
import LoadError from '../../../components/LoadError'
import { isPast } from '../../../shared/paymentPhase'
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
  confirmacion_pago:       'confirmación final',
  horarios_en_elaboracion: 'horarios en elaboración',
  horario_publicado:       'horario guía publicado, falta tu matrícula en la página de la UNI',
  cerrado:                 'horario guía publicado, falta tu matrícula en la página de la UNI'
}

// Lo que cambia la pantalla: si nada de esto cambió, no hace falta volver a dibujarla
const STAGE_KEYS = ['id', 'current_state', 'survey_closes_at', 'confirmation_closes_at', 'change_closes_at', 'payment_closes_at',
  'payment_decisions_closed_at', 'payment_form_opened_at', 'payment_form_url', 'payment_corrections_close_at', 'payment_corrections_closed_at', 'payment_closed_at']
const isSameStage = (a, b) => STAGE_KEYS.every(k => a?.[k] === b?.[k])
const STEP_KEYS = ['id', 'current_state', 'payment_decisions_closed_at', 'payment_form_opened_at', 'payment_corrections_closed_at', 'payment_closed_at']
const RECHECK_MS = 30_000

export default function SummerLayout() {
  const { profile } = useAuth()
  const [period, setPeriod] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const [moved, setMoved] = useState(false)         // quiso guardar algo de una etapa que ya pasó

  async function load() {
    setBusy(true); setError(null)
    try { setPeriod(await getActiveSummerPeriod()) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }
  useEffect(() => { load() }, [])

  // La página puede quedarse abierta mientras el administrador cambia de etapa: se revisa al volver a ella
  const latest = useRef(null)
  latest.current = period
  const refresh = useCallback(async () => {
    const now = await getActiveSummerPeriod()
    if (!isSameStage(now, latest.current)) setPeriod(now)
    return now
  }, [])
  useEffect(() => {
    let last = Date.now()
    const onShow = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < RECHECK_MS) return
      last = Date.now()
      refresh().catch(() => {})
    }
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [refresh])
  /* Antes de guardar: false si la etapa ya es otra; entonces la página se actualiza y no se guarda nada */
  const checkStage = useCallback(async () => {
    const before = latest.current
    const now = await refresh()
    const isCurrent = STEP_KEYS.every(k => now?.[k] === before?.[k])
    setMoved(!isCurrent)
    return isCurrent
  }, [refresh])

  // Al vencer el plazo se vuelve a leer la etapa. Los sondeos no vencen: los cierra el administrador
  const closesAt = { cursos_confirmados: period?.change_closes_at,
    confirmacion_pago: period?.payment_closed_at ? null
      : isPast(period?.payment_closes_at) ? period?.payment_corrections_close_at : period?.payment_closes_at }[period?.current_state]
  useEffect(() => {
    if (!closesAt) return
    const wait = new Date(closesAt) - Date.now() + 65_000
    if (wait > 86_400_000) return
    const id = setTimeout(() => { refresh().catch(() => {}) }, Math.max(wait, 5_000))
    return () => clearTimeout(id)
  }, [closesAt, period?.current_state, refresh])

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

      {moved && (
        <div className="alert alert--warning" role="alert">
          <span><strong>La etapa cambió mientras tenías la página abierta.</strong> Lo último que marcaste no se guardó. Esto es lo que toca ahora.</span>
        </div>
      )}

      {Current ? (
        <Current period={period} profile={profile} checkStage={checkStage} />
      ) : (
        <div className="alert alert--info">
          El ciclo verano está en preparación. Vuelve más tarde.
        </div>
      )}
    </div>
  )
}
