import { useEffect, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import { getMyProposals } from '../../../services/teacher.service'
import Card from '../../../components/Card'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import Button from '../../../components/Button'

const STATUS_LABEL = {
  draft:              'Borrador',
  pending_dept_head:  'Pendiente jefe',
  pending_director:   'Pendiente director',
  pending_dean:       'Pendiente decano',
  approved:           'Aprobado',
  rejected:           'Rechazado'
}

export default function ProposalsList() {
  const { period, profile } = useOutletContext()
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    if (!period?.id) { setBusy(false); return }
    ;(async () => {
      try { setRows(await getMyProposals(period.id, profile.id)) }
      finally { setBusy(false) }
    })()
  }, [period?.id])

  if (busy) return <Spinner />

  if (rows.length === 0) {
    return (
      <Card title="Mis propuestas">
        <EmptyState icon="📝" title="Aún no has creado una propuesta"
          description="Ve a 'Mi propuesta' para armar tu horario del periodo." />
      </Card>
    )
  }

  return (
    <Card title="Mis propuestas">
      {rows.map(p => (
        <div key={p.id} className="prop-card">
          <div className="prop-card__info">
            <div className="prop-card__title">
              Propuesta v{p.version} · {p.proposal_sections.length} sección(es)
            </div>
            <div className="prop-card__meta">
              Creada {new Date(p.created_at).toLocaleDateString()}
              {p.submitted_at && ` · Enviada ${new Date(p.submitted_at).toLocaleDateString()}`}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <span className={`prop-status ${p.status}`}>
              {STATUS_LABEL[p.status] ?? p.status}
            </span>
            <Link to={`/docente/horario?id=${p.id}`}>
              <Button variant="ghost" size="sm">
                {p.status === 'draft' ? 'Editar' : 'Ver'}
              </Button>
            </Link>
          </div>
        </div>
      ))}
    </Card>
  )
}
