import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getRequestGroups, getSchedulePeriod } from '../../../services/secretary.service'
import { useRole } from '../../../hooks/useRole'
import Card from '../../../components/Card'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import RequestGroupCard from './RequestGroupCard'
import Heatmap from '../../../components/charts/Heatmap'
import CourseTitle from '../../../components/CourseTitle'
import { prettyCourseName } from '../../../shared/courseName'
import { prettyPersonName } from '../../../shared/personName'
import '../secretary.css'

/* Pedidos de cambio de los alumnos en el ciclo regular. Los responde la secretaría (o el administrador). */
export default function RequestsInbox() {
  const { isSecretary } = useRole()
  const [period, setPeriod] = useState(null)
  const [groups, setGroups] = useState([])
  const [busy, setBusy]     = useState(true)
  const [error, setError]   = useState(null)
  const [moved, setMoved]   = useState(null)

  async function load(p = period) {
    setError(null)
    try { setGroups(await getRequestGroups(p.id)) } catch (e) { setError(e.message) }
  }

  useEffect(() => {
    (async () => {
      try {
        const p = await getSchedulePeriod()
        setPeriod(p)
        if (p && p.type !== 'verano') await load(p)
      } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
  }, [])

  function handleResolved(g, r) {
    setMoved(r?.moved ? g : null)
    load()
  }

  if (busy) return <Spinner label="Cargando pedidos…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!period) return <EmptyState icon="📅" title="No hay periodo activo" />
  if (period.type === 'verano') {
    return (
      <Card title="Pedidos de los alumnos">
        <EmptyState icon="☀️" title="En verano no hay pedidos de cambio"
          description="Los alumnos ven el horario compartido y deciden si se quedan en el curso. Los pedidos son solo del ciclo regular." />
      </Card>
    )
  }

  const movedAlert = moved && (
    <div className="alert alert--success" style={{ marginBottom: 12 }}>
      Listo: se movió {prettyCourseName(moved.course_name) || moved.course_code} · Sección {moved.section_code}
      {moved.from_day ? ` de ${moved.from_day} ${moved.from_start}–${moved.from_end}` : ''} a {moved.proposed_day} {moved.proposed_start}–{moved.proposed_end} en el horario de {prettyPersonName(moved.teacher_name)}.
      {moved.accepted_text ? ` Reemplazó al horario aceptado antes (${moved.accepted_text}); se avisó a esos alumnos.` : ''}
      {' '}{isSecretary
        ? <><Link to={`/secretaria/horarios/${encodeURIComponent(moved.teacher_name)}`}>Revísalo y envía el horario final</Link>.</>
        : 'La secretaría lo revisa y envía el horario final.'}
    </div>
  )

  if (groups.length === 0) {
    return (
      <>
      {movedAlert}
      <Card title="Pedidos de los alumnos">
        <EmptyState icon="📬" title="Sin pedidos pendientes"
          description="Cuando los alumnos pidan cambios de horario, aparecerán aquí." />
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
    <Card title={`Pedidos agrupados (${groups.length})`}>
      <p className="u-muted" style={{ fontSize: 13, marginBottom: 12 }}>
        Los pedidos iguales se juntan. Arriba está el más pedido de cada sección. Consulta con el docente antes de aceptar.
      </p>
      {groups.map(g => (
        <RequestGroupCard
          key={g.dedupe_hash}
          group={g}
          onResolved={r => handleResolved(g, r)}
        />
      ))}
    </Card>
    </>
  )
}
