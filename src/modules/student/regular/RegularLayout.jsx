import { useEffect, useState } from 'react'
import { Outlet, useLocation, Navigate } from 'react-router-dom'
import { useAuth } from '../../../hooks/useAuth'
import { getActiveRegularPeriod } from '../../../services/regular.service'
import Spinner from '../../../components/Spinner'
import './regular.css'

const STEPS = [
  { key: 'horarios',     label: 'Horarios' },
  { key: 'prematricula', label: 'Prematrícula' },
  { key: 'oficial',      label: 'Matrícula oficial' }
]

const STATE_TO_STEP = {
  configuracion:            -1,
  horarios_en_elaboracion:  -1,
  horarios_disponibles:      0,
  prematricula_abierta:      1,
  prematricula_cerrada:      1,
  matricula_oficial:         2
}

const STATE_TO_PATH = {
  horarios_disponibles:    '/regular/horarios',
  prematricula_abierta:    '/regular/prematricula',
  prematricula_cerrada:    '/regular/prematricula',
  matricula_oficial:       '/regular/prematricula'
}

export default function RegularLayout() {
  const { profile } = useAuth()
  const [period, setPeriod] = useState(null)
  const [busy, setBusy] = useState(true)
  const loc = useLocation()

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const p = await getActiveRegularPeriod()
        if (mounted) setPeriod(p)
      } finally {
        if (mounted) setBusy(false)
      }
    })()
    return () => { mounted = false }
  }, [])

  if (busy) return <Spinner label="Cargando ciclo regular…" />

  if (!period) {
    return (
      <div className="alert alert--info">
        No hay ningún ciclo regular activo por el momento.
      </div>
    )
  }

  const currentIdx = STATE_TO_STEP[period.current_state] ?? -1

  // Redirigir a la etapa vigente si entran a /regular
  if (loc.pathname === '/regular' || loc.pathname === '/regular/') {
    const target = STATE_TO_PATH[period.current_state]
    if (target) return <Navigate to={target} replace />
    return (
      <div className="alert alert--info">
        El ciclo regular está en preparación. Los horarios aún no han sido publicados.
      </div>
    )
  }

  return (
    <div className="regular">
      <div className="regular__stepper">
        {STEPS.map((step, i) => {
          const cls = i < currentIdx ? 'is-done'
                    : i === currentIdx ? 'is-active'
                    : ''
          return (
            <div key={step.key} className={`regular__step ${cls}`}>
              <div className="regular__step-dot">
                {i < currentIdx ? '✓' : i + 1}
              </div>
              <div className="regular__step-label">{step.label}</div>
            </div>
          )
        })}
      </div>

      <Outlet context={{ period, profile }} />
    </div>
  )
}
