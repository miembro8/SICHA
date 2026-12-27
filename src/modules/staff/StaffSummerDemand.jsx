import { useEffect, useState } from 'react'
import { getActiveSummerPeriod, splitBySchool } from '../../services/summer.service'
import DemandPanel from '../student/summer/shared/DemandPanel'
import { chartsCourse } from '../../shared/summerGroups'
import CommitmentCharts from '../student/summer/shared/CommitmentCharts'
import { useSummerDemand } from '../student/summer/shared/useSummerDemand'
import Card from '../../components/Card'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import '../student/summer/summer.css'

/* Demanda del sondeo de verano en solo lectura, para la secretaría.
   Se actualiza en vivo; las decisiones (abrir / descartar) las toma el admin. */
export default function StaffSummerDemand() {
  const [period, setPeriod] = useState(undefined)
  const [error, setError] = useState(null)

  useEffect(() => {
    getActiveSummerPeriod().then(setPeriod, e => { setError(e.message); setPeriod(null) })
  }, [])

  const { rows } = useSummerDemand(period?.id)

  if (period === undefined) return <Spinner label="Cargando demanda…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!period) return <EmptyState icon="☀️" title="No hay un sondeo de verano activo" description="Cuando se abra el sondeo verás aquí cuántos alumnos piden cada curso." />

  return (
    <Card>
      <p className="u-muted" style={{ marginTop: 0 }}>
        {period.name}. Mínimo por defecto: {period.default_min_interested} alumnos · tope por grupo: {period.default_section_capacity}.
      </p>
      {['confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados', 'confirmacion_pago'].includes(period.current_state)
        ? <CommitmentCharts rows={splitBySchool(rows).filter(r => chartsCourse(r, period.current_state))} />
        : <DemandPanel periodId={period.id} title="Demanda en vivo" />}
    </Card>
  )
}
