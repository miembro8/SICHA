import { useEffect, useState } from 'react'
import { getActiveRegularPeriod } from '../../services/regular.service'
import { getMySuggestionGroups } from '../../services/teacher.service'
import SuggestionGroupCard from '../teacher/suggestions/SuggestionGroupCard'
import Card from '../../components/Card'
import Heatmap from '../../components/charts/Heatmap'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import '../teacher/teacher.css'

export default function AdminRequests() {
  const [period, setPeriod] = useState(null)
  const [groups, setGroups] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load(p) {
    setGroups(await getMySuggestionGroups(p.id, null))
  }

  useEffect(() => {
    (async () => {
      try {
        const p = await getActiveRegularPeriod()
        setPeriod(p)
        if (p) await load(p)
      } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
  }, [])

  if (busy) return <Spinner label="Cargando solicitudes…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!period) return <EmptyState icon="📅" title="No hay un ciclo regular activo" />

  return (
    <div className="admin">
    <div style={{ marginBottom: 20 }}>
      <Card title="¿Qué días y horas piden más los alumnos?">
        <Heatmap groups={groups} />
      </Card>
    </div>
    <Card title={`Solicitudes de cambio · ${period.name} (${groups.length})`}>
      {groups.length === 0 ? (
        <EmptyState icon="📬" title="Sin solicitudes pendientes" />
      ) : groups.map(g => (
        <SuggestionGroupCard key={g.dedupe_hash} group={g} onResolved={() => load(period)} />
      ))}
    </Card>
    </div>
  )
}
