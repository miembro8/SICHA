import { useEffect, useRef, useState } from 'react'
import { supabase } from '../../../../services/supabase'
import { getDemand, getInterestedStudents, getPlanCourseIds } from '../../../../services/summer.service'
import CommitmentCharts from './CommitmentCharts'

/* schoolId: si se indica, solo se muestran los cursos del plan de esa escuela
   (EPIES o EPIEC). El conteo de un curso común a ambas es el total. */
export default function DemandPanel({ periodId, schoolId = null, title = 'Demanda en vivo' }) {
  const [rows, setRows] = useState([])
  const [students, setStudents] = useState(null)   // alumnos distintos, no elecciones
  const [busy, setBusy] = useState(true)
  const debounceRef = useRef(null)

  async function load() {
    try {
      const [data, planIds, interested] = await Promise.all([
        getDemand(periodId),
        schoolId ? getPlanCourseIds(schoolId) : Promise.resolve(null),
        getInterestedStudents(periodId, schoolId).catch(() => null)   // sin este dato, la demanda por curso igual se muestra
      ])
      setRows(data.filter(r => r.interested_count > 0 && r.course_status !== 'descartado' && (!planIds || planIds.has(r.course_id))))
      setStudents(interested)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!periodId) return
    load()

    const channel = supabase
      .channel(`demand-${periodId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'summer_demand_counts', filter: `period_id=eq.${periodId}` },
        () => {
          // Debounce: agrupar ráfagas de cambios en una sola recarga
          if (debounceRef.current) clearTimeout(debounceRef.current)
          debounceRef.current = setTimeout(load, 1500)
        }
      )
      .subscribe()

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      supabase.removeChannel(channel)
    }
  }, [periodId, schoolId])

  if (busy) {
    return (
      <div className="demand-panel">
        <h3 className="demand-panel__title">{title}</h3>
        <div className="u-muted" style={{ fontSize: 13 }}>Cargando…</div>
      </div>
    )
  }

  const okCount = rows.filter(r => !r.is_low).length

  return (
    <div className="demand-panel">
      <h3 className="demand-panel__title">
        {title}
        <span className="demand-panel__live">● en vivo</span>
      </h3>

      {rows.length > 0 && (
        <div className="demand-kpis">
          <div className="demand-kpi">
            <span className="demand-kpi__value">{students ?? '—'}</span>
            <span className="demand-kpi__label">{students === 1 ? 'alumno interesado' : 'alumnos interesados'}</span>
          </div>
          <div className="demand-kpi is-ok">
            <span className="demand-kpi__value">{okCount}</span>
            <span className="demand-kpi__label">{okCount === 1 ? 'curso alcanza el mínimo' : 'cursos alcanzan el mínimo'}</span>
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="u-muted" style={{ fontSize: 13, padding: '20px 0' }}>
          Aún no hay cursos con demanda registrada.
        </div>
      ) : (
        <CommitmentCharts rows={rows} />
      )}
    </div>
  )
}
