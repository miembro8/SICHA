import { useEffect, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { getMySuggestionGroups } from '../../../services/teacher.service'
import Card from '../../../components/Card'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import SuggestionGroupCard from './SuggestionGroupCard'

export default function SuggestionsInbox() {
  const { period } = useOutletContext()
  const [groups, setGroups] = useState([])
  const [busy, setBusy]     = useState(true)
  const [error, setError]   = useState(null)

  async function load() {
    setBusy(true); setError(null)
    try { setGroups(await getMySuggestionGroups(period.id)) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  useEffect(() => { if (period?.id) load() }, [period?.id])

  function handleResolved(hash) {
    setGroups(gs => gs.filter(g => g.dedupe_hash !== hash))
  }

  if (busy) return <Spinner label="Cargando solicitudes…" />
  if (error) return <div className="alert alert--error">{error}</div>

  if (groups.length === 0) {
    return (
      <Card title="Solicitudes de estudiantes">
        <EmptyState icon="📬" title="Sin solicitudes pendientes"
          description="Cuando los estudiantes envíen sugerencias para tus secciones, aparecerán aquí agrupadas." />
      </Card>
    )
  }

  return (
    <Card title={`Solicitudes agrupadas (${groups.length})`}>
      <p className="u-muted" style={{ fontSize: 13, marginBottom: 12 }}>
        Las solicitudes idénticas se agrupan. Acepta o rechaza el grupo completo.
      </p>
      {groups.map(g => (
        <SuggestionGroupCard
          key={g.dedupe_hash}
          group={g}
          onResolved={() => handleResolved(g.dedupe_hash)}
        />
      ))}
    </Card>
  )
}
