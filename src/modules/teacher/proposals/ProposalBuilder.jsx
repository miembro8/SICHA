import { useEffect, useMemo, useState } from 'react'
import { useOutletContext, useSearchParams, useNavigate } from 'react-router-dom'
import {
  getProposalDetail, createDraft, replaceProposalSlots,
  submitProposal, getClassrooms, getReferenceSchedules
} from '../../../services/teacher.service'
import { useAuth } from '../../../hooks/useAuth'
import Card from '../../../components/Card'
import Button from '../../../components/Button'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import WeekGrid from '../../../components/schedule/WeekGrid'
import CourseBlock from '../../../components/schedule/CourseBlock'
import { getCourseColor } from '../../../shared/schedule/colors'
import SlotEditor from './SlotEditor'
import ReferencePanel from './ReferencePanel'

const DAYS = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']

export default function ProposalBuilder() {
  const { period } = useOutletContext()
  const { profile } = useAuth()
  const [params] = useSearchParams()
  const nav = useNavigate()

  const [proposal, setProposal] = useState(null)
  const [slots, setSlots]       = useState([])          // estado local editable
  const [classrooms, setClassrooms] = useState([])
  const [references, setReferences] = useState([])
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)

  const proposalId = params.get('id')

  // Carga inicial
  useEffect(() => {
    if (!period?.id) return
    ;(async () => {
      try {
        const [rooms, refs] = await Promise.all([
          getClassrooms(),
          getReferenceSchedules(profile.full_name)
        ])
        setClassrooms(rooms)
        setReferences(refs)

        if (proposalId) {
          const detail = await getProposalDetail(proposalId)
          setProposal(detail)
          setSlots(detail.proposal_slots.map(s => ({
            id: s.id,
            section_id: s.section_id,
            day_of_week: s.day_of_week,
            start_time: s.start_time.slice(0,5),
            end_time: s.end_time.slice(0,5),
            category: s.category,
            classroom_id: s.classroom_id
          })))
        }
      } catch (e) { setError(e.message) }
      finally { setBusy(false) }
    })()
  }, [period?.id, proposalId, profile?.id])

  // Secciones del proposal
  const sections = useMemo(() => {
    if (!proposal) return []
    return proposal.proposal_sections.map(ps => {
      const sec = ps.sections
      const co = sec.course_offerings
      const course = co.courses
      return {
        section_id: sec.id,
        section_code: sec.code,
        course_id: course.id,
        course_code: course.code,
        course_name: course.name,
        cycle: course.cycle,
        color: getCourseColor(course.id),
        slots: slots
          .filter(s => s.section_id === sec.id)
          .map(s => ({
            id: s.id ?? `local-${s.section_id}-${s.day_of_week}-${s.start_time}`,
            day_of_week: s.day_of_week,
            start_time: s.start_time,
            end_time: s.end_time,
            category: s.category,
            classroom_id: s.classroom_id,
            classroom_name: classrooms.find(c => c.id === s.classroom_id)?.name
          }))
      }
    })
  }, [proposal, slots, classrooms])

  // Detección de conflictos de aula (mismo día + misma aula + solapamiento)
  const conflictSectionIds = useMemo(() => {
    const conflictSet = new Set()
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i], b = slots[j]
        if (a.day_of_week !== b.day_of_week) continue
        if (!a.classroom_id || a.classroom_id !== b.classroom_id) continue
        if (a.start_time < b.end_time && a.end_time > b.start_time) {
          conflictSet.add(a.section_id)
          conflictSet.add(b.section_id)
        }
      }
    }
    return conflictSet
  }, [slots])

  const hasConflicts = conflictSectionIds.size > 0
  const isDraft = proposal?.status === 'draft'

  async function onSave() {
    setSaving(true); setError(null); setMsg(null)
    try {
      await replaceProposalSlots(proposal.id, slots)
      setMsg('Borrador guardado')
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }

  async function onSubmit() {
    if (hasConflicts) {
      setError('Corrige los conflictos de aula antes de enviar');
      return
    }
    if (slots.length === 0) {
      setError('La propuesta no puede estar vacía');
      return
    }
    setSaving(true); setError(null); setMsg(null)
    try {
      await replaceProposalSlots(proposal.id, slots)
      await submitProposal(proposal.id)
      setMsg('Propuesta enviada al jefe de departamento')
      const fresh = await getProposalDetail(proposal.id)
      setProposal(fresh)
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }

  function addSlot(newSlot) {
    setSlots(s => [...s, newSlot])
  }
  function removeSlot(index) {
    setSlots(s => s.filter((_, i) => i !== index))
  }

  if (busy) return <Spinner />
  if (!proposal) {
    return (
      <Card title="Constructor de propuesta">
        <EmptyState icon="📝" title="Selecciona o crea una propuesta"
          description="Ve a 'Mis propuestas' o inicia una nueva desde una oferta." />
      </Card>
    )
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, color: 'var(--c-primary)' }}>
            Propuesta v{proposal.version}
          </h2>
          <span className={`prop-status ${proposal.status}`}>{proposal.status}</span>
        </div>
        {isDraft && (
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="ghost" onClick={onSave} disabled={saving}>
              {saving ? '…' : 'Guardar borrador'}
            </Button>
            <Button variant="primary" onClick={onSubmit} disabled={saving || hasConflicts}>
              Enviar al jefe
            </Button>
          </div>
        )}
      </div>

      {error && <div className="alert alert--error">{error}</div>}
      {msg && <div className="alert alert--success">{msg}</div>}
      {hasConflicts && (
        <div className="alert alert--warning">
          Hay conflictos de aula en tu propuesta. Corrígelos antes de enviar.
        </div>
      )}

      <div className="builder">
        {/* Columna izquierda: agregar slots + referencia */}
        <div className="builder__panel">
          <h3 className="builder__panel-title">
            {isDraft ? 'Agregar bloque' : 'Detalle'}
          </h3>
          {isDraft ? (
            <SlotEditor
              sections={sections}
              classrooms={classrooms}
              onAdd={addSlot}
              disabled={saving}
            />
          ) : (
            <p className="u-muted" style={{ fontSize: 13 }}>
              Esta propuesta ya no es editable.
            </p>
          )}

          <h3 className="builder__panel-title" style={{ marginTop: 20 }}>
            Referencia del periodo anterior
          </h3>
          <ReferencePanel items={references} />
        </div>

        {/* Columna central: rejilla + lista de slots */}
        <div className="builder__panel">
          <h3 className="builder__panel-title">Vista semanal</h3>
          {slots.length === 0 ? (
            <div className="week-empty">
              Aún no has agregado bloques.
              {references.length > 0 && (
                <>
                  <br />
                  <Button
                    variant="ghost" size="sm" style={{ marginTop: 12 }}
                    disabled={saving}
                    onClick={() => {
                      // Import manual desde referencia
                      const newSlots = references
                        .map(ref => {
                          const target = sections.find(s => s.course_name === ref.course_name)
                          if (!target) return null
                          return {
                            section_id: target.section_id,
                            day_of_week: ref.day_of_week,
                            start_time: String(ref.start_time).slice(0,5),
                            end_time: String(ref.end_time).slice(0,5),
                            category: ref.category,
                            classroom_id: classrooms.find(c => c.name === ref.classroom_name)?.id ?? null
                          }
                        })
                        .filter(Boolean)
                      setSlots(newSlots)
                    }}
                  >
                    Importar desde referencia
                  </Button>
                </>
              )}
            </div>
          ) : (
            <WeekGrid
              sections={sections}
              conflictKeys={conflictSectionIds}
            />
          )}

          {slots.length > 0 && (
            <>
              <h3 className="builder__panel-title" style={{ marginTop: 20 }}>
                Bloques ({slots.length})
              </h3>
              <div className="slot-list">
                {slots.map((s, i) => {
                  const sec = sections.find(x => x.section_id === s.section_id)
                  const room = classrooms.find(c => c.id === s.classroom_id)
                  return (
                    <div key={i} className="slot-item">
                      <div className="slot-item__text">
                        <div className="slot-item__main">
                          {sec?.course_code ?? '?'} · Sec. {sec?.section_code ?? '?'}
                        </div>
                        <div className="slot-item__meta">
                          {s.day_of_week} {s.start_time}–{s.end_time}
                          {' · '}{s.category}
                          {room && ` · ${room.name}`}
                        </div>
                      </div>
                      {isDraft && (
                        <button className="slot-item__del"
                          onClick={() => removeSlot(i)}>×</button>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>

        {/* Columna derecha: secciones */}
        <div className="builder__panel">
          <h3 className="builder__panel-title">Secciones incluidas</h3>
          {sections.map(sec => (
            <div key={sec.section_id} style={{
              padding: '8px 0',
              borderBottom: '1px solid #EFEAE2',
              display: 'flex', alignItems: 'center', gap: 8
            }}>
              <span style={{
                width: 10, height: 10, borderRadius: '50%',
                backgroundColor: sec.color
              }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 500 }}>
                  {sec.course_code} · Sec. {sec.section_code}
                </div>
                <div style={{ fontSize: 11, color: 'var(--c-text-muted)' }}>
                  {sec.course_name}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
