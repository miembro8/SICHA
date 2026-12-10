import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  getProposalForReview,
  approveProposal,
  rejectProposal
} from '../../services/approvals.service'
import { useRole } from '../../hooks/useRole'
import ApprovalProgress from './ApprovalProgress'
import ApprovalTimeline from './ApprovalTimeline'
import ActionDialog from './ActionDialog'
import WeekGrid from '../../components/schedule/WeekGrid'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import { getCourseColor } from '../../shared/schedule/colors'
import './approvals.css'

const ROLE_EXPECTED_STATUS = {
  dept_head: 'pending_dept_head',
  director:  'pending_director',
  dean:      'pending_dean'
}

const ROLE_ACTION_LABEL = {
  dept_head: 'Enviar al director de escuela',
  director:  'Enviar al decano',
  dean:      'Aprobar',
  admin:     'Aprobar este paso'
}

const ROLE_NEXT_LABEL = {
  dept_head: 'docente',
  director:  'jefe de departamento',
  dean:      'director de escuela'
}

export default function ProposalReview() {
  const { id } = useParams()
  const nav = useNavigate()
  const { role } = useRole()
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const [dialogMode, setDialogMode] = useState(null)
  const [msg, setMsg] = useState(null)

  async function load() {
    setBusy(true); setError(null)
    try { setData(await getProposalForReview(id)) }
    catch (e) { setError(e.message) }
    finally { setBusy(false) }
  }

  useEffect(() => { load() }, [id])

  // Adaptar proposal al formato que espera WeekGrid
  const weekSections = useMemo(() => {
    if (!data) return []
    return data.sections.map(ps => {
      const sec = ps.sections
      const course = sec.course_offerings.courses
      const slots = data.slots
        .filter(s => s.section_id === sec.id)
        .map(s => ({
          id: s.id,
          day_of_week: s.day_of_week,
          start_time: String(s.start_time).slice(0, 5),
          end_time:   String(s.end_time).slice(0, 5),
          category:   s.category,
          classroom_name: s.classrooms?.name
        }))
      return {
        section_id: sec.id,
        section_code: sec.code,
        course_code: course.code,
        course_name: course.name,
        color: getCourseColor(course.id),
        slots
      }
    })
  }, [data])

  const canAct = role === 'admin'
    ? ['pending_dept_head', 'pending_director', 'pending_dean'].includes(data?.proposal?.status)
    : data?.proposal?.status === ROLE_EXPECTED_STATUS[role]

  async function handleConfirm(comment) {
    try {
      if (dialogMode === 'approve') {
        await approveProposal(id, comment)
        setMsg('Propuesta aprobada')
      } else {
        await rejectProposal(id, comment)
        setMsg('Propuesta rechazada')
      }
      await load()
    } catch (e) {
      throw e
    }
  }

  if (busy)  return <Spinner label="Cargando propuesta…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!data) return null

  const { proposal, log } = data

  return (
    <div className="approvals">
      <div className="review__header">
        <h1 className="review__title">
          Propuesta de {proposal.teacher_name}
        </h1>
        <div className="review__meta">
          <span>Departamento: <strong>{proposal.department_name ?? '—'}</strong></span>
          {proposal.school_name && (
            <span>Escuela: <strong>{proposal.school_name}</strong></span>
          )}
          <span>Versión <strong>v{proposal.version}</strong></span>
          {proposal.submitted_at && (
            <span>Enviada: <strong>{new Date(proposal.submitted_at).toLocaleString()}</strong></span>
          )}
        </div>
        <ApprovalProgress status={proposal.status} log={log} />
      </div>

      {msg && <div className="alert alert--success">{msg}</div>}

      <div className="review">
        <div>
          <div className="review__panel">
            <h3 className="review__panel-title">Horario propuesto</h3>
            {weekSections.length === 0 || weekSections.every(s => s.slots.length === 0) ? (
              <p className="u-muted">La propuesta no contiene bloques.</p>
            ) : (
              <WeekGrid sections={weekSections} />
            )}
          </div>

          <div className="review__panel">
            <h3 className="review__panel-title">Secciones incluidas</h3>
            {weekSections.map(sec => (
              <div key={sec.section_id} className="review__section-row">
                <span className="review__color-dot" style={{ backgroundColor: sec.color }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500 }}>
                    {sec.course_code} · Sección {sec.section_code}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--c-text-muted)' }}>
                    {sec.course_name} · {sec.slots.length} bloque(s)
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="review__panel">
            <h3 className="review__panel-title">Historial de aprobaciones</h3>
            <ApprovalTimeline log={log} />
          </div>

          <div className="review__panel">
            <h3 className="review__panel-title">Acciones</h3>

            {canAct ? (
              <div className="review__actions">
                <div className="review__action-info">
                  Esta propuesta espera tu decisión.
                </div>
                <div className="review__action-buttons">
                  <Button variant="primary" onClick={() => setDialogMode('approve')}>
                    {ROLE_ACTION_LABEL[role]}
                  </Button>
                  <Button variant="ghost" onClick={() => setDialogMode('reject')}>
                    Rechazar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="review__actions">
                <div className="review__action-info is-warn">
                  {proposal.status === 'approved'
                    ? 'Esta propuesta ya fue aprobada por el decano. El horario se actualizó.'
                    : `Esta propuesta ya no espera tu acción. Estado actual: ${proposal.status}.`}
                </div>
                <Button variant="ghost" onClick={() => nav(-1)}>
                  Volver
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      <ActionDialog
        open={!!dialogMode}
        mode={dialogMode}
        onClose={() => setDialogMode(null)}
        onConfirm={handleConfirm}
      />
    </div>
  )
}
