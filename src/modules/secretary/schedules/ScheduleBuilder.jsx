import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  getSchedulePeriod, openSchedule, getProposalDetail, getReturnComment, replaceProposalSlots,
  submitProposal, getClassrooms, getReferenceSchedules, checkProposal,
  shareSummerProposal, completeSummerSchedule, checkSummerProposal, checkSummerSlot, getRequestGroups, getDiscardedSummerCourses
} from '../../../services/secretary.service'
import Card from '../../../components/Card'
import Button from '../../../components/Button'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import WeekGrid from '../../../components/schedule/WeekGrid'
import { getCourseColor } from '../../../shared/schedule/colors'
import SlotEditor from './SlotEditor'
import SlotPopover from './SlotPopover'
import ReferencePanel from './ReferencePanel'
import CourseTitle from '../../../components/CourseTitle'
import { prettyCourseName } from '../../../shared/courseName'
import { prettyPersonName } from '../../../shared/personName'
import { shortDate } from '../../admin/localDate'
import '../secretary.css'

const slotKey = s => s.id ?? `local-${s.section_id}-${s.day_of_week}-${s.start_time}`
const overlap = (a, b) =>
  a.day_of_week === b.day_of_week && a.start_time < b.end_time && a.end_time > b.start_time

const STATUS_LABEL = {
  draft: 'Borrador', approved: 'Enviado', rejected: 'Rechazado'
}

// Desde el sondeo 2 los alumnos ven el horario compartido: queda fijo salvo que el admin lo devuelva
const SHARED_IS_FIXED = ['confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados']

/* Verano: cursos del docente que no se abren y por qué */
function NotOpening({ courses }) {
  return (
    <div className="alert alert--warning">
      {courses.map(c => (
        <div key={c.course_id}>
          <strong>{prettyCourseName(c.course_name) || c.course_code} no se abre este verano.</strong> {c.reason}
        </div>
      ))}
    </div>
  )
}

/* Horario de un docente: todos sus cursos juntos */
export default function ScheduleBuilder() {
  const { docente } = useParams()
  const teacher = prettyPersonName(docente)

  const [period, setPeriod] = useState(null)
  const [proposal, setProposal] = useState(null)
  const [returnComment, setReturnComment] = useState(null)
  const [slots, setSlots]       = useState([])          // estado local editable
  const [classrooms, setClassrooms] = useState([])
  const [references, setReferences] = useState([])
  const [busy, setBusy] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)
  const [serverConflicts, setServerConflicts] = useState([])
  const [summerChecks, setSummerChecks] = useState([])   // verano: reglas y avisos
  const [picked, setPicked] = useState(null)             // verano: bloque tocado en «Vista semanal»
  const [dirty, setDirty] = useState(false)              // hay cambios sin guardar
  const [pendingReqs, setPendingReqs] = useState(0)      // regular: pedidos de alumnos sin responder

  const [discarded, setDiscarded] = useState([])         // verano: cursos que no se abren, con el motivo

  const savedSections = new Set((proposal?.proposal_slots ?? []).map(s => s.section_id))
  const missingSection = (proposal?.proposal_sections ?? []).some(ps => ps.sections.is_open && !savedSections.has(ps.section_id))

  const isSummer = period?.type === 'verano'
  const seen = !!proposal?.shared_at || proposal?.status === 'approved'   // los alumnos ya lo ven
  // Desde el sondeo 2, lo que los alumnos ven queda fijo. Si después le abren otro curso, se completa solo ese
  const completing = isSummer && SHARED_IS_FIXED.includes(period?.state) && seen && missingSection
  const isFixed = isSummer && SHARED_IS_FIXED.includes(period?.state) && seen && !missingSection
  const canShare = isSummer && !isFixed && ['cursos_en_evaluacion', ...SHARED_IS_FIXED].includes(period?.state)
  const isFinal = isSummer && ['confirmacion_pago', 'horario_publicado', 'cerrado'].includes(period?.state)   // desde la confirmación final no cambia
  const roundClosed = isSummer && ['sondeo_2_cerrado', 'cursos_confirmados'].includes(period?.state)

  async function refreshChecks(id) {
    setServerConflicts(await checkProposal(id))
    if (isSummer) setSummerChecks(await checkSummerProposal(id))
    setDirty(false)
  }

  // Carga inicial: el borrador en curso, el horario ya enviado o uno nuevo (la base decide cuál)
  useEffect(() => {
    let alive = true
    setBusy(true); setError(null); setMsg(null); setProposal(null)
    ;(async () => {
      try {
        const per = await getSchedulePeriod()
        if (!alive) return
        setPeriod(per)
        if (!per) return
        const summer = per.type === 'verano'
        const id = await openSchedule(per.id, docente)
        const [detail, rooms, refs, off, comment] = await Promise.all([
          getProposalDetail(id), getClassrooms(),
          // En verano no hay horario de referencia: se arma desde cero
          summer ? [] : getReferenceSchedules(docente, per.id),
          summer ? getDiscardedSummerCourses(per.id) : [],
          getReturnComment(id)
        ])
        const isDraftNow = detail.status === 'draft'
        const [conflicts, rules] = await Promise.all([
          isDraftNow ? checkProposal(id) : [], isDraftNow && summer ? checkSummerProposal(id) : []
        ])
        if (!alive) return
        setClassrooms(rooms); setReferences(refs); setDiscarded(off); setReturnComment(comment)
        setServerConflicts(conflicts); setSummerChecks(rules); setDirty(false)
        setProposal(detail)
        setSlots(detail.proposal_slots.map(s => ({
          id: s.id,
          section_id: s.section_id,
          day_of_week: s.day_of_week,
          start_time: s.start_time,
          end_time: s.end_time,
          category: s.category,
          classroom_id: s.classroom_id,
          teacher_name: s.teacher_name
        })))
        if (!summer) {
          getRequestGroups(per.id, docente)
            .then(gs => alive && setPendingReqs(gs.reduce((n, g) => n + (g.demand_count ?? 0), 0)), () => {})
        }
      } catch (e) { if (alive) setError(e.message) }
      finally { if (alive) setBusy(false) }
    })()
    return () => { alive = false }
  }, [docente])

  const closePicked = useCallback(() => setPicked(null), [])

  // Secciones del proposal
  const sections = useMemo(() => {
    if (!proposal) return []
    const courseOf = ps => ps.sections.course_offerings.course_id
    // Verano: solo los grupos que siguen abiertos; los cursos que no se abren van aparte
    const active = proposal.proposal_sections.filter(ps => !isSummer || ps.sections.is_open)
    return active.map(ps => {
      const sec = ps.sections
      const co = sec.course_offerings
      const course = co.courses
      const siblings = active.filter(x => courseOf(x) === courseOf(ps))
      return {
        section_id: sec.id,
        // Verano: sin letra. Si dicta dos grupos del mismo curso, «Grupo 1» y «Grupo 2»
        section_code: isSummer ? null : sec.code,
        group_label: isSummer && siblings.length > 1 ? `Grupo ${siblings.indexOf(ps) + 1}` : null,
        course_id: course.id,
        course_code: course.code,
        course_name: course.name,
        color: getCourseColor(course.id),
        slots: slots
          .filter(s => s.section_id === sec.id)
          .map(s => ({
            id: slotKey(s),
            day_of_week: s.day_of_week,
            start_time: s.start_time,
            end_time: s.end_time,
            category: s.category,
            classroom_id: s.classroom_id,
            classroom_name: classrooms.find(c => c.id === s.classroom_id)?.name
          }))
      }
    })
  }, [proposal, slots, classrooms, isSummer])

  const missingNames = [...new Set(sections.filter(s => !savedSections.has(s.section_id))
    .map(s => prettyCourseName(s.course_name) || s.course_code))].join(', ')

  // Verano: cursos que tenía a su cargo y no se abren
  const notOpening = useMemo(() => {
    const mine = new Set((proposal?.proposal_sections ?? []).map(ps => ps.sections.course_offerings.course_id))
    return discarded.filter(c => mine.has(c.course_id))
  }, [proposal, discarded])

  // Cruces entre bloques propios. Regular: solo si es la misma aula. Verano: siempre,
  // porque el docente no puede estar en dos lugares a la vez
  const conflictSectionIds = useMemo(() => {
    const conflictSet = new Set()
    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const a = slots[i], b = slots[j]
        if (!isSummer && (!a.classroom_id || a.classroom_id !== b.classroom_id)) continue
        if (overlap(a, b)) {
          conflictSet.add(a.section_id)
          conflictSet.add(b.section_id)
        }
      }
    }
    return conflictSet
  }, [slots, isSummer])

  const hasConflicts = conflictSectionIds.size > 0
  const isDraft = proposal?.status === 'draft'
  const summerLocked = isSummer && (isFixed || isFinal)
  const canEdit = (isDraft || completing) && !summerLocked
  const isMissing = id => !savedSections.has(id)

  async function onSave() {
    setSaving(true); setError(null); setMsg(null)
    try {
      await replaceProposalSlots(proposal.id, slots)
      await refreshChecks(proposal.id)
      setProposal(p => ({ ...p, shared_at: null }))
      setMsg(isSummer && proposal.shared_at ? 'Borrador guardado. Vuelve a compartirlo para que los alumnos vean el cambio.' : 'Borrador guardado')
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }

  async function onSubmit() {
    if (hasConflicts) {
      setError('Corrige los conflictos de aula antes de enviar');
      return
    }
    if (slots.length === 0) {
      setError('El horario no puede estar vacío');
      return
    }
    setSaving(true); setError(null); setMsg(null)
    try {
      await replaceProposalSlots(proposal.id, slots)
      const found = await checkProposal(proposal.id)
      setServerConflicts(found)
      if (found.some(c => c.conflict_type === 'aula_ocupada')) {
        throw new Error('Hay un aula ocupada por otro curso en el mismo horario. Revisa la lista de cruces.')
      }
      if (found.some(c => c.conflict_type === 'mismo_ciclo')) {
        throw new Error('El horario choca con un curso del mismo ciclo y sección. Revisa la lista de cruces.')
      }
      await submitProposal(proposal.id)
      setMsg('Horario enviado. Ya es el horario final; el administrador lo publica.')
      const fresh = await getProposalDetail(proposal.id)
      setProposal(fresh)
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }

  // Las reglas se revisan con lo último guardado; si hay cambios sin guardar, se revisan al compartir
  const ruleBreaks = dirty ? [] : summerChecks.filter(c => c.severity === 'regla')

  // Cruce (mismo ciclo o misma aula) con un docente que aún no comparte: gana quien comparte primero
  const draftBreaks = dirty ? [] : summerChecks.filter(c => c.severity === 'regla_borrador')
  // En verano el cruce del propio docente ya sale como regla, no se repite aquí
  const shownConflicts = isSummer ? serverConflicts.filter(c => c.conflict_type !== 'docente_ocupado') : serverConflicts
  // El error al compartir repite la regla: se muestra una sola vez, en su recuadro
  const shownError = ruleBreaks.some(c => c.message === error) ? null : error

  async function onShare() {
    if (slots.length === 0) { setError('Agrega al menos un bloque antes de compartir'); return }
    setSaving(true); setError(null); setMsg(null)
    try {
      if (completing) {
        await completeSummerSchedule(proposal.id, slots.filter(s => isMissing(s.section_id)))
        await refreshChecks(proposal.id)
      } else {
        await replaceProposalSlots(proposal.id, slots)
        await refreshChecks(proposal.id)
        await shareSummerProposal(proposal.id)
      }
      setProposal(await getProposalDetail(proposal.id))
      setMsg(roundClosed
        ? 'Horario compartido. Ya es el definitivo.'
        : period.state === 'confirmacion_final'
          ? 'Horario compartido. Los alumnos ya lo ven y es el definitivo.'
          : 'Horario compartido. Los alumnos lo verán en el sondeo 2 y decidirán con él.')
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }

  // Verano: se revisa antes de que el bloque entre a «Vista semanal»
  async function checkSlot(slot, editing = null) {
    const own = slots.filter(s => s !== editing && overlap(s, slot)).map(s => {
      const sec = sections.find(x => x.section_id === s.section_id)
      const name = [prettyCourseName(sec?.course_name) || sec?.course_code, sec?.group_label].filter(Boolean).join(', ')
      return `Ya dicta ${name} de ${s.start_time} a ${s.end_time}. Un docente no puede estar en dos lugares a la vez.`
    })
    const found = await checkSummerSlot(proposal.id, slot)
    // Cursos de ciclos distintos sí pueden cruzarse, aunque haya alumnos en los dos (Helfer, 1 ene)
    return [...own, ...found.filter(c => c.severity === 'regla').map(c => c.message)]
  }
  function addSlot(newSlot) {
    setSlots(s => [...s, newSlot]); setDirty(true)
  }
  // Verano: cambia un bloque en su sitio. Devuelve los motivos si no puede
  async function changeSlot(before, after) {
    const blocks = await checkSlot(after, before)
    if (!blocks.length) { setSlots(all => all.map(s => (s === before ? after : s))); setDirty(true); setMsg(null); setPicked(null) }
    return blocks
  }
  function removeSlot(index) {
    setSlots(s => s.filter((_, i) => i !== index)); setDirty(true)
  }

  const pickedSlot = picked && slots.find(s => slotKey(s) === picked.block.slotId)
  const back = <Link className="link-button" to="/secretaria/horarios">← Todos los cursos</Link>

  if (busy) return <Spinner label="Abriendo horario…" />
  if (!proposal) {
    return (
      <Card title={`Horario de ${teacher}`}>
        {error ? <div className="alert alert--error">{error}</div> : <EmptyState icon="📅" title="No hay periodo activo" />}
        {back}
      </Card>
    )
  }

  // Ningún curso suyo se abre: no hay horario que armar, compartir ni enviar
  if (isSummer && sections.length === 0) {
    return (
      <Card title={`Horario de ${teacher}`}>
        {notOpening.length > 0 ? (
          <>
            <NotOpening courses={notOpening} />
            <p style={{ margin: '12px 0 0' }}>No hace falta compartir ningún horario.</p>
          </>
        ) : (
          <EmptyState icon="☀️" title="Este docente ya no tiene cursos de verano"
            description="El administrador cambió los docentes propuestos." />
        )}
        <div style={{ marginTop: 16 }}>
          {back}
        </div>
      </Card>
    )
  }

  return (
    <div>
      {back}
      <div className="builder__head">
        <div>
          <h2>{teacher}</h2>
          <span className={`prop-status ${proposal.status}`}>{isSummer && seen ? (proposal.status === 'approved' ? 'Horario definitivo' : 'Compartido con alumnos') : STATUS_LABEL[proposal.status] ?? proposal.status}</span>
        </div>
        {isDraft && !isSummer && (
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="ghost" onClick={onSave} disabled={saving}>
              {saving ? '…' : 'Guardar borrador'}
            </Button>
            <Button variant="primary" onClick={onSubmit} disabled={saving || hasConflicts}>
              Enviar horario final
            </Button>
          </div>
        )}
        {isSummer && canEdit && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {!completing && (
              <Button variant="ghost" onClick={onSave} disabled={saving}>
                {saving ? '…' : 'Guardar borrador'}
              </Button>
            )}
            <span title={!canShare ? 'Se habilita cuando el administrador pasa a «Cursos en evaluación»' : ruleBreaks.length ? 'Primero corrige el cruce' : ''}>
              <Button variant="primary" onClick={onShare}
                disabled={saving || !canShare || hasConflicts || ruleBreaks.length > 0}>
                {completing ? 'Compartir lo que falta' : 'Compartir con alumnos'}
              </Button>
            </span>
          </div>
        )}
      </div>

      {notOpening.length > 0 && <NotOpening courses={notOpening} />}
      {isFinal && (
        <div className="alert alert--info">
          {period.state === 'confirmacion_pago' ? 'Los alumnos ya están confirmando con este horario' : 'El horario guía ya se publicó'} y es definitivo. Si algo cambia, avísale al administrador por WhatsApp.
        </div>
      )}
      {isSummer && !isFinal && (
        <div className="alert alert--info">
          {completing
            ? <><strong>Falta el horario de {missingNames}.</strong> Agrega solo sus bloques y compártelos. Los demás cursos ya quedaron fijos.</>
            : seen
            ? <>Compartido con los alumnos{proposal.shared_at && ` el ${shortDate(proposal.shared_at)}`}. {
              roundClosed ? 'El sondeo 2 ya cerró: este horario es definitivo y ya no cambia.'
                : isFixed ? 'Es el horario definitivo: solo cambia si el administrador te lo devuelve antes de que cierre el sondeo 2.'
                : 'Puedes corregirlo hasta que se abra el sondeo 2; si cambias algo, vuelve a compartirlo.'}</>
            : proposal.returned_at
              ? <><strong>El administrador devolvió este horario.</strong>{returnComment && ` Pide: «${returnComment}».`} Los alumnos ven «Horario en revisión» hasta que lo compartas otra vez.</>
              : <>Todavía no se comparte con los alumnos: ellos ven «Horario: todavía no disponible». Desde el sondeo 2, lo que compartes es el horario definitivo.</>}
        </div>
      )}
      {!isSummer && proposal.status === 'approved' && (
        <div className="alert alert--success">
          Este horario ya se envió como final{proposal.submitted_at ? ` el ${new Date(proposal.submitted_at).toLocaleString()}` : ''}.
          {' '}Si necesitas cambiarlo, pide al administrador que lo devuelva.
        </div>
      )}
      {!isSummer && isDraft && pendingReqs > 0 && (
        <div className="alert alert--info">
          Hay {pendingReqs} {pendingReqs === 1 ? 'pedido de alumno sin responder' : 'pedidos de alumnos sin responder'} en «Pedidos de cambio».
          {' '}Si envías el horario final ahora, esos pedidos se cierran y SICHA avisa a cada alumno cuál quedó como horario final.
        </div>
      )}
      {shownError && <div className="alert alert--error">{shownError}</div>}
      {msg && <div className="alert alert--success">{msg}</div>}
      {dirty && isSummer && canEdit && (
        <div className="alert alert--warning">Tienes cambios sin {completing ? 'compartir. Al compartir' : 'guardar. Al guardar o compartir'}, SICHA vuelve a revisar las reglas.</div>
      )}
      {ruleBreaks.length > 0 && (
        <div className="alert alert--error">
          <strong>Cruce no permitido.</strong> Un docente no puede estar en dos lugares a la vez, y a la misma hora no pueden ir dos cursos del mismo ciclo ni usar la misma aula.
          <ul style={{ margin: '6px 0 0 18px' }}>
            {ruleBreaks.map((c, i) => (
              <li key={i}>{c.day_of_week} {c.start_time}–{c.end_time}: {c.message}
                {c.other_teacher && ` (docente: ${c.other_teacher})`}</li>
            ))}
          </ul>
          <div style={{ marginTop: 6 }}>No podrás compartir el horario hasta que lo corrijas.</div>
        </div>
      )}
      {draftBreaks.length > 0 && (
        <div className="alert alert--warning">
          <strong>Advertencia: cruce con un horario que todavía no se comparte.</strong>
          <ul style={{ margin: '6px 0 0 18px' }}>
            {draftBreaks.map((c, i) => (
              <li key={i}>{c.day_of_week} {c.start_time}–{c.end_time}: {c.message}</li>
            ))}
          </ul>
          <div style={{ marginTop: 6 }}>
            {proposal.shared_at
              ? 'Este horario ya se compartió, así que conserva su lugar. Habrá que cambiar el del otro docente para poder compartirlo.'
              : 'Todavía puedes compartir. El primero que se comparta conserva su lugar; en el otro habrá que cambiar la hora o el aula.'}
          </div>
        </div>
      )}
      {summerChecks.some(c => c.severity === 'aviso') && (
        <div className="alert alert--info">
          <strong>Para que lo sepas (no impide compartir):</strong>
          <ul style={{ margin: '6px 0 0 18px' }}>
            {summerChecks.filter(c => c.severity === 'aviso').map((c, i) => (
              <li key={i}>{c.day_of_week} {c.start_time}–{c.end_time}: {c.message}</li>
            ))}
          </ul>
        </div>
      )}
      {hasConflicts && (
        <div className="alert alert--warning">
          {isSummer
            ? 'Hay dos clases a la misma hora. Un docente no puede estar en dos lugares a la vez: quita uno de los bloques.'
            : 'Hay conflictos de aula en este horario. Corrígelos antes de enviar.'}
        </div>
      )}
      {shownConflicts.length > 0 && (
        <div className="alert alert--warning">
          <strong>Cruces con otros cursos (según el último guardado):</strong>
          <ul style={{ margin: '6px 0 0 18px' }}>
            {shownConflicts.map((c, i) => (
              <li key={i}>
                {c.conflict_type === 'aula_ocupada' ? 'Aula ocupada'
                  : c.conflict_type === 'mismo_ciclo' ? 'Choca con un curso del mismo ciclo'
                  : 'Docente ocupado'}: {c.course_code}{!isSummer && ` Sec. ${c.section_code}`},
                {' '}{c.day_of_week} {String(c.start_time).slice(0, 5)}–{String(c.end_time).slice(0, 5)}
                {c.classroom_name && ` en ${c.classroom_name}`}
              </li>
            ))}
          </ul>
          <div style={{ fontSize: 12, marginTop: 4 }}>
            Si el aula está ocupada o choca con un curso del mismo ciclo{!isSummer && ' y sección'}, no podrás {isSummer ? 'compartir' : 'enviar'} el horario.{!isSummer && ' Si es un cruce de docente, solo es un aviso.'}
          </div>
        </div>
      )}

      <div className="builder">
        {/* Columna izquierda: agregar slots + referencia */}
        <div className="builder__panel">
          <h3 className="builder__panel-title">
            {canEdit ? 'Agregar bloque' : 'Detalle'}
          </h3>
          {canEdit ? (
            <SlotEditor
              sections={completing ? sections.filter(s => isMissing(s.section_id)) : sections}
              classrooms={classrooms}
              onAdd={addSlot}
              onCheck={isSummer ? slot => checkSlot(slot) : undefined}
              weekOnly={isSummer}
              disabled={saving}
            />
          ) : (
            <p className="u-muted" style={{ fontSize: 13 }}>
              {isFixed
                ? 'Los alumnos ya ven este horario, así que quedó fijo.'
                : 'Este horario ya no se puede editar.'}
            </p>
          )}

          {!isSummer && (
            <>
              <h3 className="builder__panel-title" style={{ marginTop: 20 }}>
                Referencia del periodo anterior
              </h3>
              <ReferencePanel items={references} />
            </>
          )}
        </div>

        {/* Columna central: rejilla + lista de slots */}
        <div className="builder__panel">
          <h3 className="builder__panel-title">Vista semanal</h3>
          {slots.length === 0 ? (
            <div className="week-empty">
              Aún no hay bloques.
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
            <>
              {isSummer && canEdit && (
                <p className="u-muted" style={{ fontSize: 13, margin: '0 0 8px' }}>{completing ? 'Solo puedes cambiar o quitar los bloques que estás agregando.' : 'Toca un bloque para cambiar su día, hora o aula, o para quitarlo.'}</p>
              )}
              <div className={isSummer && canEdit ? 'week-pick' : undefined}>
                <WeekGrid
                  sections={sections}
                  conflictKeys={conflictSectionIds}
                  onBlockClick={isSummer && canEdit && !saving
                    ? (block, e) => (!completing || isMissing(block.sectionId)) && setPicked({ block, anchor: { x: e.clientX, y: e.clientY } })
                    : undefined}
                />
              </div>
              {pickedSlot && canEdit && (
                <SlotPopover
                  key={picked.block.slotId}
                  slot={pickedSlot}
                  classrooms={classrooms}
                  onChange={after => changeSlot(pickedSlot, after)}
                  block={picked.block}
                  anchor={picked.anchor}
                  onClose={closePicked}
                  onRemove={() => {
                    setSlots(all => all.filter(s => slotKey(s) !== picked.block.slotId))
                    setDirty(true); setMsg(null); setPicked(null)
                  }}
                />
              )}
            </>
          )}

          {/* Verano: cada bloque se ve y se quita en «Vista semanal» */}
          {!isSummer && slots.length > 0 && (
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
                          <CourseTitle inline name={sec?.course_name} code={sec?.course_code ?? '?'} section={sec?.section_code} extra={sec?.group_label} />
                        </div>
                        <div className="slot-item__meta">
                          {s.day_of_week} {s.start_time}–{s.end_time}
                          {' · '}{s.category}
                          {room && ` · ${room.name}`}
                          {s.teacher_name && s.teacher_name !== docente && ` · Dicta ${prettyPersonName(s.teacher_name)}`}
                        </div>
                      </div>
                      {canEdit && (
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
          <h3 className="builder__panel-title">{isSummer ? 'Sus cursos' : 'Sus secciones'}</h3>
          {sections.map(sec => (
            <div key={sec.section_id} style={{
              padding: '8px 0',
              borderBottom: '1px solid var(--c-border-soft)',
              display: 'flex', alignItems: 'center', gap: 8
            }}>
              <span style={{
                width: 10, height: 10, borderRadius: '50%',
                backgroundColor: sec.color
              }} />
              <div>
                <div style={{ fontSize: 13 }}>
                  <CourseTitle name={sec.course_name} code={sec.course_code} section={sec.section_code} extra={sec.group_label} />
                </div>
              </div>
            </div>
          ))}
          {notOpening.map(c => (
            <div key={c.course_id} className="course-off">
              <CourseTitle name={c.course_name} code={c.course_code} />
              <span className="course-off__tag">No se abre</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
