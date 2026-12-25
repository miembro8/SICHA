import { useCallback, useEffect, useMemo, useState } from 'react'
import { useOutletContext, useSearchParams, useNavigate, Link } from 'react-router-dom'
import {
  getProposalDetail, createDraft, replaceProposalSlots,
  submitProposal, getClassrooms, getReferenceSchedules, checkProposal,
  shareSummerProposal, checkSummerProposal, checkSummerSlot, getMySuggestionGroups, getDiscardedSummerCourses
} from '../../../services/teacher.service'
import { useAuth } from '../../../hooks/useAuth'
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

const slotKey = s => s.id ?? `local-${s.section_id}-${s.day_of_week}-${s.start_time}`
const overlap = (a, b) =>
  a.day_of_week === b.day_of_week && a.start_time < b.end_time && a.end_time > b.start_time


const STATUS_LABEL = {
  draft: 'Borrador', approved: 'Enviada', rejected: 'Rechazada'
}

// Verano: antes de esto no hay nada que armar (primero la demanda, luego el admin asigna cursos)
const SUMMER_BEFORE_COURSES = ['configuracion', 'sondeo_abierto']
const NO_SUMMER_COURSES = 'Aún no tienes cursos de verano asignados'   // mensaje de create_proposal_draft

const SUMMER_WAIT = {
  configuracion: 'El sondeo aún no empieza. Primero los alumnos eligen sus cursos; después el administrador decide cuáles se abren y te asigna los tuyos.',
  sondeo_abierto: 'El sondeo sigue abierto y los alumnos están eligiendo cursos. Cuando cierre, el administrador decidirá cuáles se abren y te avisaremos si te asigna uno.',
  sondeo_cerrado: 'El sondeo ya cerró. El administrador está decidiendo qué cursos se abren; te avisaremos si te asigna uno.',
  cursos_en_evaluacion: 'El administrador está abriendo los cursos y asignando docentes. Te avisaremos si te asigna uno.',
  confirmacion_final: 'Los alumnos ya están en el sondeo 2. Te avisaremos si el administrador te asigna un curso.',
  sondeo_2_cerrado: 'El sondeo 2 ya cerró. Te avisaremos si el administrador te asigna un curso.'
}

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
  const [serverConflicts, setServerConflicts] = useState([])
  const [summerChecks, setSummerChecks] = useState([])   // verano: reglas y avisos
  const [picked, setPicked] = useState(null)             // verano: bloque tocado en «Vista semanal»
  const [dirty, setDirty] = useState(false)              // hay cambios sin guardar
  const [pendingReqs, setPendingReqs] = useState(0)      // regular: pedidos de alumnos sin responder

  const [waiting, setWaiting] = useState(false)          // verano: aún no tiene cursos que armar
  const [discarded, setDiscarded] = useState([])         // verano: cursos que no se abren, con el motivo

  // Le asignaron otra sección después de compartir: puede agregar su horario
  const savedSections = new Set((proposal?.proposal_slots ?? []).map(s => s.section_id))
  const missingSection = (proposal?.proposal_sections ?? []).some(ps => ps.sections.is_open && !savedSections.has(ps.section_id))

  const isSummer = period?.type === 'verano'
  // Verano: se comparte también con el sondeo 2 abierto; una vez que los alumnos lo ven, queda fijo
  const canShare = isSummer && (period?.state === 'cursos_en_evaluacion'
    || (['confirmacion_final', 'sondeo_2_cerrado', 'cursos_confirmados'].includes(period?.state)
        && (!proposal?.shared_at || missingSection)))
  const isFinal = isSummer && ['horario_publicado', 'cerrado'].includes(period?.state)   // guía publicada: definitivo
  const canSendSummer = isSummer && period?.state === 'cursos_confirmados'

  async function refreshChecks(id) {
    setServerConflicts(await checkProposal(id))
    if (isSummer) setSummerChecks(await checkSummerProposal(id))
    setDirty(false)
  }

  const proposalId = params.get('id')

  // Carga inicial
  useEffect(() => {
    if (!period?.id) return
    setBusy(true); setWaiting(false)
    ;(async () => {
      try {
        const [rooms, refs] = await Promise.all([
          getClassrooms(),
          // En verano no hay horario de referencia: se arma desde cero
          period.type === 'verano' ? Promise.resolve([]) : getReferenceSchedules(profile.id, period.id)
        ])
        setClassrooms(rooms)
        setReferences(refs)
        if (period.type !== 'verano') {
          getMySuggestionGroups(period.id, profile.id)
            .then(gs => setPendingReqs(gs.reduce((n, g) => n + (g.demand_count ?? 0), 0)))
            .catch(() => {})
        }

        // «Mi propuesta» abre directo el horario: el borrador en curso, el horario ya enviado
        // o uno nuevo copiado del último horario (la base decide cuál).
        if (!proposalId) {
          if (period.type === 'verano' && SUMMER_BEFORE_COURSES.includes(period.state)) {
            setWaiting(true)
            return
          }
          const id = await createDraft({ periodId: period.id })
          nav(`/docente/horario?id=${id}`, { replace: true })
          return
        }
        if (proposalId) {
          const [detail, off] = await Promise.all([
            getProposalDetail(proposalId),
            period.type === 'verano' ? getDiscardedSummerCourses(period.id) : Promise.resolve([])
          ])
          setProposal(detail)
          setDiscarded(off)
          setSlots(detail.proposal_slots.map(s => ({
            id: s.id,
            section_id: s.section_id,
            day_of_week: s.day_of_week,
            start_time: s.start_time,
            end_time: s.end_time,
            category: s.category,
            classroom_id: s.classroom_id
          })))
          if (detail.status === 'draft') await refreshChecks(proposalId)
        }
      } catch (e) {
        if (period.type === 'verano' && e.message?.startsWith(NO_SUMMER_COURSES)) setWaiting(true)
        else setError(e.message)
      }
      finally { setBusy(false) }
    })()
  }, [period?.id, period?.state, proposalId, profile?.id])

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
  const summerLocked = isSummer && !canShare
  const canEdit = isDraft && !summerLocked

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
      setError(isSummer ? 'Tienes dos clases a la misma hora. Corrígelo antes de enviar.' : 'Corrige los conflictos de aula antes de enviar');
      return
    }
    if (slots.length === 0) {
      setError('La propuesta no puede estar vacía');
      return
    }
    setSaving(true); setError(null); setMsg(null)
    try {
      // En verano se envía tal cual se compartió (guardar de nuevo lo «descomparte»)
      if (!isSummer) await replaceProposalSlots(proposal.id, slots)
      const found = await checkProposal(proposal.id)
      setServerConflicts(found)
      if (found.some(c => c.conflict_type === 'aula_ocupada')) {
        throw new Error('Hay un aula ocupada por otro curso en el mismo horario. Revisa la lista de cruces.')
      }
      if (found.some(c => c.conflict_type === 'mismo_ciclo')) {
        throw new Error('Tu horario choca con un curso del mismo ciclo y sección. Revisa la lista de cruces.')
      }
      if (isSummer) {
        const rules = await checkSummerProposal(proposal.id)
        setSummerChecks(rules)
        if (rules.some(c => c.severity === 'regla')) throw new Error(rules.find(c => c.severity === 'regla').message)
      }
      await submitProposal(proposal.id)
      setMsg('Horario enviado. Ya es tu horario final; el administrador lo publica.')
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
      await replaceProposalSlots(proposal.id, slots)
      await refreshChecks(proposal.id)
      await shareSummerProposal(proposal.id)
      setProposal(await getProposalDetail(proposal.id))
      setMsg('Horario compartido. Los alumnos lo verán en el sondeo 2 y decidirán si se quedan en el curso.')
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }

  // Verano: se revisa antes de que el bloque entre a «Vista semanal»
  async function checkSlot(slot) {
    const own = slots.filter(s => overlap(s, slot)).map(s => {
      const sec = sections.find(x => x.section_id === s.section_id)
      const name = [prettyCourseName(sec?.course_name) || sec?.course_code, sec?.group_label].filter(Boolean).join(', ')
      return `Ya dictas ${name} de ${s.start_time} a ${s.end_time}. Un docente no puede estar en dos lugares a la vez.`
    })
    const found = await checkSummerSlot(proposal.id, slot)
    return {
      blocks: [...own, ...found.filter(c => c.severity === 'regla').map(c => c.message)],
      warnings: found.filter(c => c.severity !== 'regla').map(c => c.message)
    }
  }
  function addSlot(newSlot) {
    setSlots(s => [...s, newSlot]); setDirty(true)
  }
  function removeSlot(index) {
    setSlots(s => s.filter((_, i) => i !== index)); setDirty(true)
  }

  async function onStart() {
    setSaving(true); setError(null)
    try {
      const id = await createDraft({ periodId: period.id })
      nav(`/docente/horario?id=${id}`)
    } catch (e) { setError(e.message) }
    finally { setSaving(false) }
  }

  if (busy) return <Spinner />
  if (!period) return null
  if (!proposal && waiting) {
    return (
      <Card title="Mi propuesta de horario">
        <EmptyState icon="⏳" title="Todavía no tienes cursos de verano asignados"
          description={SUMMER_WAIT[period.state] ?? 'El administrador no te ha asignado cursos de verano. Si crees que es un error, avísale.'} />
        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <Link to="/demanda-verano"><Button variant="ghost">Ver la demanda de verano</Button></Link>
        </div>
      </Card>
    )
  }
  if (!proposal) {
    return (
      <Card title="Mi propuesta de horario">
        <EmptyState icon="📝" title="Arma tu horario para este periodo"
          description={isSummer
            ? 'En verano armas tu horario desde cero. Primero lo compartes con los alumnos, que en el sondeo 2 deciden si se quedan en el curso; después lo envías como horario final.'
            : 'SICHA copia tu último horario para que solo cambies lo necesario. Cuando esté listo, lo envías y queda como tu horario final.'} />
        {error && <div className="alert alert--error">{error}</div>}
        <div style={{ textAlign: 'center', marginTop: 12 }}>
          <Button variant="primary" onClick={onStart} disabled={saving}>
            {saving ? 'Preparando…' : 'Empezar o continuar mi propuesta'}
          </Button>
        </div>
      </Card>
    )
  }

  // Ningún curso suyo se abre: no hay horario que armar, compartir ni enviar
  if (isSummer && sections.length === 0) {
    return (
      <Card title="Mi propuesta de horario">
        {notOpening.length > 0 ? (
          <>
            <NotOpening courses={notOpening} />
            <p style={{ margin: '12px 0 0' }}>No tienes que compartir ni enviar ningún horario.</p>
          </>
        ) : (
          <EmptyState icon="☀️" title="No tienes cursos de verano a tu cargo"
            description="El administrador cambió los docentes propuestos. Si crees que es un error, avísale." />
        )}
        <div style={{ marginTop: 16 }}>
          <Link to="/demanda-verano"><Button variant="ghost">Ver la demanda de verano</Button></Link>
        </div>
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
          <span className={`prop-status ${proposal.status}`}>{STATUS_LABEL[proposal.status] ?? proposal.status}</span>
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
        {isDraft && isSummer && !isFinal && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {!summerLocked && (
              <Button variant="ghost" onClick={onSave} disabled={saving}>
                {saving ? '…' : 'Guardar borrador'}
              </Button>
            )}
            <span title={!canShare ? 'Los alumnos ya ven tu horario. Para cambiarlo, pide al administrador que te lo devuelva' : ruleBreaks.length ? 'Primero corrige el cruce' : ''}>
              <Button variant={canSendSummer ? 'ghost' : 'primary'} onClick={onShare}
                disabled={saving || !canShare || hasConflicts || ruleBreaks.length > 0}>
                1. Compartir con alumnos
              </Button>
            </span>
            <span title={!canSendSummer ? 'Se habilita cuando termina el sondeo 2 de los alumnos' : !proposal.shared_at ? 'Primero comparte tu horario con los alumnos' : ''}>
              <Button variant="primary" onClick={onSubmit}
                disabled={saving || !canSendSummer || !proposal.shared_at || hasConflicts || ruleBreaks.length > 0}>
                2. Enviar horario final
              </Button>
            </span>
          </div>
        )}
      </div>

      {notOpening.length > 0 && <NotOpening courses={notOpening} />}
      {isFinal && (
        <div className="alert alert--info">
          El horario guía ya se publicó y es definitivo. Si algo cambia, avísale al administrador por WhatsApp.
        </div>
      )}
      {isSummer && isDraft && !isFinal && (
        <div className="alert alert--info">
          {proposal.shared_at
            ? <>Compartido con los alumnos el {new Date(proposal.shared_at).toLocaleString()}. {canShare ? 'Si cambias algo, vuelve a compartirlo.' : 'Ya lo están viendo; si necesitas cambiarlo, pide al administrador que te lo devuelva.'}</>
            : proposal.returned_at
              ? <><strong>El administrador te devolvió este horario.</strong> Los alumnos ven «Horario en revisión» hasta que lo compartas otra vez.</>
              : <>Aún no lo compartes con los alumnos: ellos ven «Horario: todavía no disponible».</>}
          {' '}Orden en verano: compartir → los alumnos deciden en el sondeo 2 → enviar horario final.
        </div>
      )}
      {proposal.status === 'approved' && (
        <div className="alert alert--success">
          Ya enviaste este horario como final{proposal.submitted_at ? ` el ${new Date(proposal.submitted_at).toLocaleString()}` : ''}.
          {!isFinal && ' Si necesitas cambiarlo, pide al administrador que te lo devuelva.'}
        </div>
      )}
      {!isSummer && isDraft && pendingReqs > 0 && (
        <div className="alert alert--info">
          Tienes {pendingReqs} {pendingReqs === 1 ? 'pedido de alumno sin responder' : 'pedidos de alumnos sin responder'} en «Solicitudes».
          {' '}Si envías tu horario final ahora, esos pedidos se cierran y SICHA avisa a cada alumno cuál quedó como horario final.
        </div>
      )}
      {shownError && <div className="alert alert--error">{shownError}</div>}
      {msg && <div className="alert alert--success">{msg}</div>}
      {dirty && isSummer && isDraft && (
        <div className="alert alert--warning">Tienes cambios sin guardar. Al guardar o compartir, SICHA vuelve a revisar las reglas.</div>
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
          <div style={{ marginTop: 6 }}>No podrás compartir ni enviar tu horario hasta que lo corrijas.</div>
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
              ? 'Ya compartiste tu horario, así que conservas tu lugar. El otro docente tendrá que cambiar el suyo para poder compartir.'
              : 'Todavía puedes compartir. El primero que comparta conserva su lugar; el otro tendrá que cambiar la hora o el aula.'}
          </div>
        </div>
      )}
      {summerChecks.some(c => c.severity === 'aviso') && (
        <div className="alert alert--warning">
          <strong>Avisos (tú decides):</strong>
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
            ? 'Tienes dos clases a la misma hora. Un docente no puede estar en dos lugares a la vez: quita uno de los bloques.'
            : 'Hay conflictos de aula en tu propuesta. Corrígelos antes de enviar.'}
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
            Si el aula está ocupada o choca con un curso del mismo ciclo{!isSummer && ' y sección'}, no podrás enviar la propuesta.{!isSummer && ' Si es un cruce de docente, solo es un aviso.'}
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
              sections={sections}
              classrooms={classrooms}
              onAdd={addSlot}
              onCheck={isSummer ? checkSlot : undefined}
              disabled={saving}
            />
          ) : (
            <p className="u-muted" style={{ fontSize: 13 }}>
              {summerLocked && isDraft && !isFinal
                ? (canSendSummer
                  ? 'Tu curso se abre. Los alumnos ya ven este horario, así que quedó fijo: solo falta enviarlo.'
                  : 'Los alumnos ya ven este horario en el sondeo 2, así que quedó fijo. Cuando termine, solo falta enviarlo.')
                : 'Esta propuesta ya no es editable.'}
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
            <>
              {isSummer && canEdit && (
                <p className="u-muted" style={{ fontSize: 13, margin: '0 0 8px' }}>Toca un bloque para ver su detalle o quitarlo.</p>
              )}
              <div className={isSummer && canEdit ? 'week-pick' : undefined}>
                <WeekGrid
                  sections={sections}
                  conflictKeys={conflictSectionIds}
                  onBlockClick={isSummer && canEdit && !saving
                    ? (block, e) => setPicked({ block, anchor: { x: e.clientX, y: e.clientY } })
                    : undefined}
                />
              </div>
              {picked && canEdit && (
                <SlotPopover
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
          <h3 className="builder__panel-title">{isSummer ? 'Tus cursos' : 'Secciones incluidas'}</h3>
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
