import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMyQueue, getSharedSchedules } from '../../services/approvals.service'
import Card from '../../components/Card'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import Button from '../../components/Button'
import './approvals.css'

// Solo el admin: horarios que los docentes ya enviaron como finales.
// Ya no hay cadena de aprobación (jefe → director → decano).
const ctx = {
  base: '/admin/propuestas',
  title: 'Horarios enviados por los docentes',
  emptyTitle: 'Aún no hay horarios enviados',
  emptyDesc: 'Cuando un docente envíe su horario final aparecerá aquí. Puedes revisarlo y, si hace falta, devolvérselo.'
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
    <Card title={`Horarios que ya ven los alumnos (${shared.length})`}>
      <p className="u-muted" style={{ marginTop: 0 }}>
        Son del sondeo 2. Si hace falta un cambio, devuélveselo al docente: los alumnos verán «Horario en revisión» hasta que lo publique otra vez.
      </p>
      {shared.map(row => (
        <div key={row.proposal_id} className="queue__item">
          <div className="queue__info">
            <div className="queue__title">{row.teacher_name}</div>
            <div className="queue__stats">
              <span><strong>{row.sections_count}</strong> {row.sections_count === 1 ? 'grupo' : 'grupos'}</span>
              <span><strong>{row.slots_count}</strong> {row.slots_count === 1 ? 'bloque' : 'bloques'}</span>
              <span>Publicado {new Date(row.shared_at).toLocaleDateString()}</span>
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
    <Card title={`${ctx.title} (${rows.length})`}>
      {rows.map(row => (
        <div key={row.proposal_id} className="queue__item">
          <div className="queue__info">
            <div className="queue__title">{row.teacher_name}</div>
            <div className="queue__meta">
              {row.school_name ?? '—'}
            </div>
            <div className="queue__stats">
              <span><strong>{row.sections_count}</strong> {row.is_summer ? 'grupo(s)' : 'secciones'}</span>
              <span><strong>{row.slots_count}</strong> bloques</span>
              {row.submitted_at && (
                <span>Enviada {new Date(row.submitted_at).toLocaleDateString()}</span>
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
