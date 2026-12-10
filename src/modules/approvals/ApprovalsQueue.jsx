import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMyQueue } from '../../services/approvals.service'
import { useRole } from '../../hooks/useRole'
import Card from '../../components/Card'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import Button from '../../components/Button'
import './approvals.css'

const ROLE_CONTEXT = {
  dept_head: {
    base: '/jefe/propuestas',
    title: 'Propuestas pendientes de mi departamento',
    emptyTitle: 'Sin propuestas pendientes',
    emptyDesc: 'Cuando los docentes de tu departamento envíen propuestas, aparecerán aquí.'
  },
  director: {
    base: '/director/propuestas',
    title: 'Propuestas pendientes de mi escuela',
    emptyTitle: 'Sin propuestas pendientes',
    emptyDesc: 'Cuando el jefe de departamento apruebe una propuesta, aparecerá aquí.'
  },
  admin: {
    base: '/admin/propuestas',
    title: 'Propuestas pendientes (todas)',
    emptyTitle: 'Sin propuestas pendientes',
    emptyDesc: 'Aquí verás cualquier propuesta que esté esperando una aprobación.'
  },
  dean: {
    base: '/decano/propuestas',
    title: 'Propuestas pendientes de aprobación final',
    emptyTitle: 'Sin propuestas para aprobación final',
    emptyDesc: 'Cuando el director de escuela apruebe una propuesta, aparecerá aquí.'
  }
}

export default function ApprovalsQueue() {
  const { role } = useRole()
  const ctx = ROLE_CONTEXT[role]
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const data = await getMyQueue()
        if (mounted) setRows(data)
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setBusy(false)
      }
    })()
    return () => { mounted = false }
  }, [])

  if (busy) return <Spinner label="Cargando cola…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!ctx)  return null

  if (rows.length === 0) {
    return (
      <Card title={ctx.title}>
        <EmptyState icon="✅" title={ctx.emptyTitle} description={ctx.emptyDesc} />
      </Card>
    )
  }

  return (
    <Card title={`${ctx.title} (${rows.length})`}>
      {rows.map(row => (
        <div key={row.proposal_id} className="queue__item">
          <div className="queue__info">
            <div className="queue__title">{row.teacher_name}</div>
            <div className="queue__meta">
              {row.department_name ?? '—'}
              {row.school_name && ` · ${row.school_name}`}
            </div>
            <div className="queue__stats">
              <span><strong>{row.sections_count}</strong> secciones</span>
              <span><strong>{row.slots_count}</strong> bloques</span>
              {row.submitted_at && (
                <span>Enviada {new Date(row.submitted_at).toLocaleDateString()}</span>
              )}
            </div>
          </div>
          <div>
            <Link to={`${ctx.base}/${row.proposal_id}`}>
              <Button variant="primary" size="sm">Revisar</Button>
            </Link>
          </div>
        </div>
      ))}
    </Card>
  )
}
