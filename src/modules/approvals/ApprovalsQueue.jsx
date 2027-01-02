import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMyQueue, getSharedSchedules } from '../../services/approvals.service'
import Card from '../../components/Card'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import './approvals.css'

// Solo el admin: horarios que la secretaría ya envió como finales.
// Ya no hay cadena de aprobación (jefe → director → decano).
const ctx = {
  base: '/admin/propuestas',
  title: 'Horarios enviados por la secretaría',
  emptyTitle: 'Aún no hay horarios enviados',
  emptyDesc: 'Cuando la secretaría comparta un horario de verano o envíe uno del ciclo regular aparecerá aquí. Puedes revisarlo y, si hace falta, devolverlo.'
}

export default function ApprovalsQueue() {
  const [rows, setRows] = useState([])
  const [shared, setShared] = useState([])   // verano: ya los ven los alumnos, aún no son finales
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const [data, visible] = await Promise.all([getMyQueue(), getSharedSchedules()])
        if (mounted) { setRows(data); setShared(visible) }
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setBusy(false)
      }
    })()
    return () => { mounted = false }
  }, [])

  if (busy) return <Spinner label="Cargando horarios…" />
  if (error) return <div className="alert alert--error">{error}</div>

  const sharedCard = shared.length > 0 && (
    <Card title={`Horarios compartidos, todavía pueden cambiar (${shared.length})`}>
      <p className="u-muted" style={{ marginTop: 0 }}>
        Los alumnos ya los ven en el sondeo 2. Si hace falta un cambio, devuélvelo a la secretaría antes de que cierre el sondeo 2: los alumnos verán «Horario en revisión» hasta que lo comparta otra vez. Al cerrar, todos quedan fijos.
      </p>
      {shared.map(row => (
        <div key={row.proposal_id} className="queue__item">
          <div className="queue__info">
            <div className="queue__title">{row.course_names || row.teacher_name}</div>
            {row.course_names && <div className="queue__meta">{prettyPersonName(row.teacher_name)}</div>}
            <div className="queue__stats">
              <span><strong>{row.sections_count}</strong> {row.sections_count === 1 ? 'grupo' : 'grupos'}</span>
              <span><strong>{row.slots_count}</strong> {row.slots_count === 1 ? 'bloque' : 'bloques'}</span>
              <span>Compartido el {new Date(row.shared_at).toLocaleDateString()}</span>
            </div>
          </div>
          <Link to={`${ctx.base}/${row.proposal_id}`}><Button variant="primary" size="sm">Ver</Button></Link>
        </div>
      ))}
    </Card>
  )

  if (rows.length === 0) {
    return sharedCard || (
      <Card title={ctx.title}>
        <EmptyState icon="✅" title={ctx.emptyTitle} description={ctx.emptyDesc} />
      </Card>
    )
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
    {sharedCard}
    <Card title={`${rows.every(r => r.is_summer) ? 'Horarios definitivos' : ctx.title} (${rows.length})`}>
      {rows.map(row => (
        <div key={row.proposal_id} className="queue__item">
          <div className="queue__info">
            <div className="queue__title">{row.course_names || row.teacher_name}</div>
            {row.course_names && <div className="queue__meta">{prettyPersonName(row.teacher_name)}</div>}
            {row.school_name && <div className="queue__meta">{row.school_name}</div>}
            <div className="queue__stats">
              <span><strong>{row.sections_count}</strong> {!row.is_summer ? 'secciones' : row.sections_count === 1 ? 'grupo' : 'grupos'}</span>
              <span><strong>{row.slots_count}</strong> bloques</span>
              {row.submitted_at && (
                <span>{row.is_summer ? 'Definitivo desde el' : 'Enviada'} {new Date(row.submitted_at).toLocaleDateString()}</span>
              )}
            </div>
          </div>
          <div>
            <Link to={`${ctx.base}/${row.proposal_id}`}>
              <Button variant="primary" size="sm">Ver</Button>
            </Link>
          </div>
        </div>
      ))}
    </Card>
    </div>
  )
}
