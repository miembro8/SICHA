import { useEffect, useState } from 'react'
import { getDemand, getInterestedStudents, getPlanCourseIds } from '../../../../services/summer.service'
import CommitmentCharts from './CommitmentCharts'
import { watchDemand } from './liveDemand'

/* schoolId: si se indica, solo se muestran los cursos del plan de esa escuela
   (EPIES o EPIEC). El conteo de un curso común a ambas es el total.
   refreshKey: al cambiar, recarga al momento (el alumno acaba de guardar su voto). */
export default function DemandPanel({ periodId, schoolId = null, refreshKey = 0, title = 'Demanda' }) {
  const [rows, setRows] = useState([])
  const [students, setStudents] = useState(null)   // alumnos distintos, no elecciones
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load() {
    try {
      const [data, planIds, interested] = await Promise.all([
        getDemand(periodId),
        schoolId ? getPlanCourseIds(schoolId) : Promise.resolve(null),
        getInterestedStudents(periodId, schoolId).catch(() => null)   // sin este dato, la demanda por curso igual se muestra
      ])
      setRows(data.filter(r => r.interested_count > 0 && r.course_status !== 'descartado' && (!planIds || planIds.has(r.course_id))))
      setStudents(interested)
      setError(null)
    } catch (e) {
      setError(e.message)   // si ya había datos, se siguen viendo
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!periodId) return
    load()
    return watchDemand(load)
  }, [periodId, schoolId])

  useEffect(() => { if (refreshKey) load() }, [refreshKey])

  if (busy || (error && rows.length === 0)) {
    return (
      <div className="demand-panel">
        <h3 className="demand-panel__title">{title}</h3>
        <div className="u-muted" style={{ fontSize: 13 }}>{busy ? 'Cargando…' : 'No se pudo cargar la demanda. Se volverá a intentar en un par de minutos.'}</div>
      </div>
    )
  }

  const okCount = rows.filter(r => !r.is_low).length

  return (
    <div className="demand-panel">
      <h3 className="demand-panel__title">
        {title}
        <span className="demand-panel__live">● cada 2 min</span>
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
