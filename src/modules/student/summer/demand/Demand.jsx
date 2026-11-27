import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { getDemand } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'
import DemandBar from './DemandBar'

export default function Demand() {
  const { period } = useOutletContext()
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const [err, setErr]   = useState(null)

  useEffect(() => {
    (async () => {
      try {
        const data = await getDemand(period.id)
        setRows(data.filter(r => r.interested_count > 0))
      } catch (e) { setErr(e.message) }
      finally { setBusy(false) }
    })()
  }, [period.id])

  if (busy) return <Spinner label="Calculando demanda…" />
  if (err)  return <div className="alert alert--error">{err}</div>

  if (rows.length === 0) {
    return (
      <Card title="Demanda de cursos">
        <EmptyState
          icon="📊"
          title="Aún no hay demanda registrada"
          description="Cuando los estudiantes completen el sondeo aparecerán los cursos aquí."
        />
      </Card>
    )
  }

  const maxCount = Math.max(...rows.map(r => r.interested_count), 1)

  return (
    <Card title="Demanda de cursos">
      <p className="summer__hint">
        Cada barra representa un curso. Color guinda: menos de 15 interesados
        (podría no abrirse). Turquesa: 15 o más.
      </p>
      {rows.map(r => (
        <DemandBar key={r.course_id} row={r} maxCount={maxCount} />
      ))}
    </Card>
  )
}
