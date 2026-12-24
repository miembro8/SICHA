import { useEffect, useState } from 'react'
import { useOutletContext, Link } from 'react-router-dom'
import { getMySuggestionGroups } from '../../../services/teacher.service'
import Card from '../../../components/Card'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import SuggestionGroupCard from './SuggestionGroupCard'
import Heatmap from '../../../components/charts/Heatmap'
import CourseTitle from '../../../components/CourseTitle'
import { prettyCourseName } from '../../../shared/courseName'

export default function SuggestionsInbox() {
  const { period, profile } = useOutletContext()
  const [groups, setGroups] = useState([])
  const [busy, setBusy]     = useState(true)
  const [error, setError]   = useState(null)
  const [moved, setMoved]   = useState(null)

  async function load() {
    setBusy(true); setError(null)
    try { setGroups(await getMySuggestionGroups(period.id, profile.id)) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  useEffect(() => { if (period?.id && period.type !== 'verano') load(); else setBusy(false) }, [period?.id])

  function handleResolved(g, r) {
    setMoved(r?.moved ? g : null)
    load()
  }

  if (period?.type === 'verano') {
    return (
      <Card title="Solicitudes de estudiantes">
        <EmptyState icon="☀️" title="En verano no hay solicitudes de cambio"
          description="Los alumnos ven el horario que compartes y confirman si se quedan en el curso o se retiran. Las solicitudes son solo del ciclo regular." />
      </Card>
    )
  }
  if (busy) return <Spinner label="Cargando solicitudes…" />
  if (error) return <div className="alert alert--error">{error}</div>

  const movedAlert = moved && (
    <div className="alert alert--success" style={{ marginBottom: 12 }}>
      Listo: se movió {prettyCourseName(moved.course_name) || moved.course_code} · Sección {moved.section_code}
      {moved.from_day ? ` de ${moved.from_day} ${moved.from_start}–${moved.from_end}` : ''} a {moved.proposed_day} {moved.proposed_start}–{moved.proposed_end} en tu propuesta.
      {moved.accepted_text ? ` Reemplazó al horario que habías aceptado (${moved.accepted_text}); se avisó a esos alumnos.` : ''}
      {' '}<Link to="/docente/horario">Revisa «Mi propuesta» y envía tu horario</Link>.
    </div>
  )

  if (groups.length === 0) {
    return (
      <>
      {movedAlert}
      <Card title="Solicitudes de estudiantes">
        <EmptyState icon="📬" title="Sin solicitudes pendientes"
          description="Cuando los estudiantes pidan cambios en tus secciones, aparecerán aquí." />
      </Card>
      </>
    )
  }

  const top = [...groups].sort((a, b) => (b.demand_count ?? 0) - (a.demand_count ?? 0))[0]

  return (
    <>
    {movedAlert}
    <div className="teacher__overview">
      <Card title="El cambio más pedido">
        {top ? (
          <div className="teacher__top">
            <div className="teacher__top-count">{top.demand_count}<span>alumnos</span></div>
            <div>
              <CourseTitle name={top.course_name} code={top.course_code} section={top.section_code} />
              <p style={{ margin: '6px 0 0' }}>
                {top.proposed_day
                  ? (top.from_day ? `De ${top.from_day} ${top.from_start}–${top.from_end} a ` : 'Pasar a ')
                    + `${top.proposed_day} ${top.proposed_start}–${top.proposed_end}`
                  : (top.details || 'Otro cambio')}
              </p>
            </div>
          </div>
        ) : null}
      </Card>
      <Card title="Días y horas que piden">
        <Heatmap groups={groups} />
      </Card>
    </div>
    <Card title={`Solicitudes agrupadas (${groups.length})`}>
      <p className="u-muted" style={{ fontSize: 13, marginBottom: 12 }}>
        Los pedidos iguales se juntan. Arriba está el más pedido de cada sección. Tú decides cuál aceptar.
      </p>
      {groups.map(g => (
        <SuggestionGroupCard
          key={g.dedupe_hash}
          group={g}
          onResolved={r => handleResolved(g, r)}
        />
      ))}
    </Card>
    </>
  )
}
