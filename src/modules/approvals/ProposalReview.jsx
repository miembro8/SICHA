import { useEffect, useMemo, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import {
  getProposalForReview,
  returnProposal,
  returnSharedSchedule
} from '../../services/approvals.service'
import ApprovalTimeline from './ApprovalTimeline'
import ActionDialog from './ActionDialog'
import WeekGrid from '../../components/schedule/WeekGrid'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import { getCourseColor } from '../../shared/schedule/colors'
import './approvals.css'
import CourseTitle from '../../components/CourseTitle'

const STATUS_LABEL = {
  draft: 'Borrador (devuelto a la secretaría)', approved: 'Enviado (final)', rejected: 'Rechazado'
}

export default function ProposalReview() {
  const { id } = useParams()
  const nav = useNavigate()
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
        group_label: ps.group_label,
        course_code: course.code,
        course_name: course.name,
        color: getCourseColor(course.id),
        slots
      }
    })
  }, [data])

  // Solo el admin entra aquí. Puede devolver a la secretaría un horario enviado.
  const isShared = data?.proposal?.status === 'draft' && !!data.proposal.shared_at   // verano: ya lo ven los alumnos
  const canAct = !data?.proposal?.is_final && (data?.proposal?.status === 'approved' || isShared)

  async function handleConfirm(comment) {
    await (isShared ? returnSharedSchedule : returnProposal)(id, comment)
    setMsg('Horario devuelto a la secretaría')
    await load()
  }

  if (busy)  return <Spinner label="Cargando horario…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!data) return null

  const { proposal, log } = data

  return (
    <div className="approvals">
      <div className="review__header">
        <h1 className="review__title">
          Horario de {proposal.teacher_name}
        </h1>
        <div className="review__meta">
          {proposal.school_name && (
            <span>Escuela: <strong>{proposal.school_name}</strong></span>
          )}
          <span>Versión <strong>v{proposal.version}</strong></span>
          {proposal.submitted_at && (
            <span>Enviada: <strong>{new Date(proposal.submitted_at).toLocaleString()}</strong></span>
          )}
        </div>
        <div className="review__meta">
          <span>Estado: <strong>{isShared ? 'Publicado para los alumnos (sondeo 2)' : proposal.is_summer && proposal.status === 'approved' ? 'Horario definitivo' : STATUS_LABEL[proposal.status] ?? proposal.status}</strong></span>
        </div>
      </div>

      {msg && <div className="alert alert--success">{msg}</div>}

      <div className="review">
        <div>
          <div className="review__panel">
            <h3 className="review__panel-title">{isShared || proposal.is_summer ? 'Horario que ven los alumnos' : 'Horario enviado'}</h3>
            {weekSections.length === 0 || weekSections.every(s => s.slots.length === 0) ? (
              <p className="u-muted">El horario no tiene bloques.</p>
            ) : (
              <WeekGrid sections={weekSections} />
            )}
          </div>

          <div className="review__panel">
            <h3 className="review__panel-title">{proposal.is_summer ? 'Cursos incluidos' : 'Secciones incluidas'}</h3>
            {weekSections.map(sec => (
              <div key={sec.section_id} className="review__section-row">
                <span className="review__color-dot" style={{ backgroundColor: sec.color }} />
                <div style={{ flex: 1 }}>
                  <CourseTitle name={sec.course_name} code={sec.course_code} section={sec.section_code}
                    extra={[sec.group_label, `${sec.slots.length} bloque(s)`].filter(Boolean).join(' · ')} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="review__panel">
            <h3 className="review__panel-title">Historial</h3>
            <ApprovalTimeline log={log} />
          </div>

          <div className="review__panel">
            <h3 className="review__panel-title">Acciones</h3>

            {canAct ? (
              <div className="review__actions">
                <div className="review__action-info">
                  {isShared
                    ? 'Los alumnos ya ven este horario. Si hace falta cambiarlo, devuélvelo a la secretaría: ellos verán «Horario en revisión» hasta que lo comparta otra vez.'
                    : 'La secretaría ya envió este horario como final y se aplicó al horario vigente. Si hace falta corregirlo, devuélvelo.'}
                </div>
                <div className="review__action-buttons">
                  <Button variant="primary" onClick={() => setDialogMode('return')}>
                    Devolver a la secretaría
                  </Button>
                </div>
              </div>
            ) : (
              <div className="review__actions">
                <div className="review__action-info is-warn">
                  {proposal.status === 'draft' && !isShared
                    ? `La secretaría está corrigiendo este horario. Volverá a aparecer cuando lo ${proposal.is_summer ? 'comparta' : 'envíe'}.`
                    : proposal.is_final
                    ? 'El sondeo 2 ya cerró, así que este horario es definitivo y ya no se puede devolver. Si algo cambia, avisa por WhatsApp.'
                    : `Estado actual: ${STATUS_LABEL[proposal.status] ?? proposal.status}.`}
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
