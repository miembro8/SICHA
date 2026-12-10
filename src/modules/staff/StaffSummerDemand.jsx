import { useEffect, useState } from 'react'
import { getActiveSummerPeriod } from '../../services/summer.service'
import DemandPanel from '../student/summer/shared/DemandPanel'
import Card from '../../components/Card'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import { useAuth } from '../../hooks/useAuth'
import '../student/summer/summer.css'

/* Demanda del sondeo de verano en solo lectura, para docentes y autoridades.
   Se actualiza en vivo; las decisiones (abrir / descartar) las toma el admin. */
export default function StaffSummerDemand() {
  const [period, setPeriod] = useState(undefined)
  const [error, setError] = useState(null)
  const { role, profile } = useAuth()
  // El director ve solo los cursos de su escuela; el resto, ambas escuelas
  const schoolId = role === 'director' ? profile?.school_id : null

  useEffect(() => {
    getActiveSummerPeriod().then(setPeriod, e => { setError(e.message); setPeriod(null) })
  }, [])

  if (period === undefined) return <Spinner label="Cargando demanda…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!period) return <EmptyState icon="☀️" title="No hay un sondeo de verano activo" description="Cuando se abra el sondeo verás aquí cuántos alumnos piden cada curso." />

  return (
    <Card>
      <p className="u-muted" style={{ marginTop: 0 }}>
        {period.name}. Mínimo por defecto: {period.default_min_interested} alumnos · tope por sección: {period.default_section_capacity}.
      </p>
      <DemandPanel periodId={period.id} schoolId={schoolId} title="Demanda en vivo" />
    </Card>
  )
}
