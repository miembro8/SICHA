import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  getRound2Options, getChangeSlots, getMySummerPlan, getMySurveyRecord,
  getMyAcademicContext, getStudentCreditsRecord, saveRound2Credits, submitRound2
} from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'
import CourseTitle from '../../../../components/CourseTitle'
import GroupsNote from '../shared/GroupsNote'
import { LetterNote } from '../../../../components/LetterTag'
import WeekGrid from '../../../../components/schedule/WeekGrid'
import { getCourseColor } from '../../../../shared/schedule/colors'
import { dayName } from '../../../../shared/schedule/days'
import { prettyCourseName } from '../../../../shared/courseName'
import CycleFilter, { matchesCycle, electiveLabel } from '../shared/CycleFilter'
import DiscardedNotice from '../shared/DiscardedNotice'
import PrereqList from '../shared/PrereqList'
import { prereqClash } from '../shared/prereqClash'
import { advanceClash, isAdvance, limitText, tooManyText } from '../shared/courseLimits'
import ChosenCourses, { ChosenBar } from './ChosenCourses'
import CommitmentCharts from '../shared/CommitmentCharts'
import { useSummerDemand } from '../shared/useSummerDemand'
import { soles } from '../shared/price'
import { groupLabels } from '../../../../shared/summerGroups'
import { DEFAULT_SUMMER_COURSES, EXPECTED_LAST_PERIOD_CODE, MAX_PERIOD_CREDITS } from '../constants'

const fmt = iso => (iso ? new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' }).replace(/\.$/, '') : null)   // sin el punto de «p. m.»: lo pone la frase
const nameOf = c => prettyCourseName(c.course_name) || c.course_code
const namesOf = list => new Intl.ListFormat('es').format(list.map(nameOf))   // «A, B y C»
const overlap = (a, b) => a.day_of_week === b.day_of_week && a.start_time < b.end_time && b.start_time < a.end_time
// Dos cursos se cruzan si no hay ninguna combinación de grupos que se pueda llevar a la vez
const coursesClash = (a, b) => {
  const withSlots = c => c.sections.filter(s => s.slots.length > 0)
  const as = withSlots(a), bs = withSlots(b)
  return as.length > 0 && bs.length > 0 &&
    as.every(x => bs.every(y => x.slots.some(p => y.slots.some(q => overlap(p, q)))))
}

const labelsOf = c => groupLabels(c.sections.map(s => s.teacher_name))

const NOT_YET = 'todavía no disponible'

// La lista viene ordenada: primero los abiertos. Los descartados por el admin no llegan
const GROUPS = [
  { status: 'confirmado', title: 'Cursos abiertos' },
  { status: 'en_sondeo',  title: 'Todavía no se abren', hint: 'También puedes elegirlos: tu voto cuenta. Si un curso llega al mínimo, el tercio estudiantil decide si lo abre.' }
]

/* Precio y alumnos primero, luego el docente. Los días y horas van plegados;
   «Horario en revisión» y «todavía no disponible» se ven siempre. */
function PickInfo({ option: o, live, expanded, unsigned, canChange }) {
  const isOpen = o.course_status === 'confirmado'
  const labels = labelsOf(o)
  return (
    <>
      <div className="round2-pick__top">
        {isOpen && (live.price_per_student != null
          ? <span className="round2-pick__price"><strong>{soles(live.price_per_student)}</strong> <small>precio estimado</small></span>
          : <span className="u-muted">Precio: {NOT_YET}</span>)}
        <span className={`round2-pick__count ${live.interested >= live.min_interested ? 'is-ok' : ''}`}>
          {live.interested} {live.interested === 1 ? 'alumno' : 'alumnos'} <small>· mínimo {live.min_interested}</small>
        </span>
      </div>
      {o.course_status === 'en_sondeo' && <div className="round2-pick__section u-muted">Docente, horario y precio: {NOT_YET}</div>}
      <GroupsNote teachers={o.sections.map(sec => sec.teacher_name)} />
      {o.sections.map((sec, g) => (
        <div key={sec.section_code} className="round2-pick__section">
          <div>{sec.teacher_name ? <strong>{sec.teacher_name}</strong> : <span className="u-muted">Docente: {NOT_YET}</span>}{labels[g] && labels[g] !== sec.teacher_name && ` · ${labels[g]}`}</div>
          {sec.slots.length === 0
            ? (sec.schedule_status === 'en_revision'
              ? <div className="round2-pick__review">Horario en revisión</div>
              : <div className="u-muted">Horario: {NOT_YET}</div>)
            : expanded && sec.slots.map((s, i) => (
              <div key={i}>{dayName(s.day_of_week)} {s.start_time}–{s.end_time}{s.classroom_name ? ` · ${s.classroom_name}` : ''}</div>
            ))}
        </div>
      ))}
      {isOpen && live.has_letter && <LetterNote status={unsigned ? 'unsigned' : o.selected ? 'fixed' : 'new'} canChange={canChange} />}
      {o.locked && !live.has_letter && <div className="u-muted" style={{ fontSize: 12 }}>Este curso se mantiene.</div>}
    </>
  )
}

/* Sondeo 2: el alumno decide de nuevo si lleva o no cada curso. Docente, horario y precio aparecen a medida que salen (mode = 'round2').
   Con mode = 'change' es el plazo para reemplazar un curso que no llegó al mínimo. */
export default function SecondSurvey({ period, profile, checkStage, mode = 'round2' }) {
  const isChange = mode === 'change'
  const [options, setOptions]   = useState([])
  const [picked, setPicked]     = useState([])        // course_id elegidos, en orden
  const [shown, setShown]       = useState([])        // los del bloque de arriba: elegidos y los que marcó «No lo llevo»
  const [answers, setAnswers]   = useState({})        // prerrequisitos por curso
  const [relativeCycle, setRelativeCycle] = useState(null)
  const [notOpen, setNotOpen]   = useState([])        // elegidos antes que no se abren
  const [slots, setSlots]       = useState(0)
  const [noOther, setNoOther]   = useState(false)     // plazo de cambio: decidió no llevar otro curso
  const [cycleFilter, setCycleFilter] = useState('')
  const [expanded, setExpanded] = useState([])        // cursos con los días y horas a la vista
  const [record, setRecord]     = useState(null)      // créditos oficiales
  const [survey, setSurvey]     = useState(null)      // mi registro del sondeo
  const [credits, setCredits]   = useState('')
  const [busy, setBusy]         = useState(true)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState(null)
  const [msg, setMsg]           = useState(null)

  const { rows: demand, reload: reloadDemand } = useSummerDemand(period.id)          // alumnos y precio
  const liveOf = o => demand.find(d => d.course_id === o.course_id) ?? o

  const MAX = period.max_courses_per_student ?? DEFAULT_SUMMER_COURSES
  const closesAt = isChange ? period.change_closes_at : period.confirmation_closes_at
  const isPast = Boolean(closesAt) && new Date() >= new Date(closesAt)
  // Pasada su fecha, el sondeo 2 sigue abierto si falta docente, horario o precio de algún curso
  const isOpen = isChange ? !isPast : period.current_state !== 'sondeo_2_cerrado'
  const historyIncludesCurrent = record?.last_period_code === EXPECTED_LAST_PERIOD_CODE
  const needsCredits = !isChange && !survey && !historyIncludesCurrent

  async function load() {
    const [opts, plan, rec, sv, n, context] = await Promise.all([
      getRound2Options(period.id), getMySummerPlan(period.id),
      getStudentCreditsRecord(profile.code), getMySurveyRecord(period.id, profile.id),
      isChange ? getChangeSlots(period.id) : Promise.resolve(0),
      getMyAcademicContext(period.id)
    ])
    setOptions(opts)
    setRelativeCycle(context?.relative_cycle ?? null)
    const mine = opts.filter(o => o.selected).map(o => o.course_id)
    setPicked(mine); setShown(mine)
    setAnswers(Object.fromEntries(opts.map(o => [o.course_id, { prerequisites: o.prerequisites }])))
    setNotOpen(plan.filter(c => !c.withdrawn && c.course_status === 'descartado'))
    setNoOther(Boolean(sv?.change_confirmed_at) && !opts.some(o => o.selected && !o.locked))
    setRecord(rec); setSurvey(sv); setSlots(n)
    setCredits(sv ? String(sv.declared_recent_credits) : '')
  }

  useEffect(() => {
    let alive = true
    setBusy(true)
    load().catch(e => alive && setError(e.message)).finally(() => alive && setBusy(false))
    return () => { alive = false }
  }, [period.id, profile?.id, mode])

  const chosen = useMemo(
    () => picked.map(id => options.find(o => o.course_id === id)).filter(Boolean), [picked, options])
  // Lo eligió cuando ya tenía carta y falta en ella: todavía no cuenta y puede quitarlo
  const isUnsigned = o => Boolean(survey?.summer_selections?.some(s => s.course_id === o.course_id && s.signature_pending))
  // Está en la carta: no puede quitarlo
  const isFixed = o => Boolean(o.selected && liveOf(o).has_letter && !isUnsigned(o))
  const locked = options.filter(o => o.locked)
  const tooMany = chosen.length > MAX   // guardó 3 cuando el límite era por créditos
  const clashOf = o => prereqClash(o, chosen) ?? advanceClash(o, chosen, relativeCycle)
  // En el plazo de cambio, además, solo se reemplazan los cursos que no se abrieron
  const canAdd = chosen.length < MAX && (!isChange || picked.length < locked.length + slots)
  // Plazo de cambio: «no llevar» es una decisión que se marca; sin marcar nada, todavía no decide
  const noOtherLabel = locked.length > 0 ? 'No llevar otro curso' : 'No llevar ningún curso'
  const undecided = isChange && !noOther && chosen.length === locked.length

  // Solo se guarda si algo es distinto de lo ya guardado
  const savedIds = options.filter(o => o.selected).map(o => o.course_id)
  const answeredChange = isChange && Boolean(survey?.change_confirmed_at)
  const savedNoOther = answeredChange && savedIds.length === locked.length
  const hasChanges = picked.length !== savedIds.length || picked.some(id => !savedIds.includes(id)) || (isChange && noOther !== savedNoOther)

  const clashIds = useMemo(() => new Set(chosen.flatMap((a, i) => chosen.slice(i + 1)
    .filter(b => coursesClash(a, b)).flatMap(b => [a.course_id, b.course_id]))), [chosen])
  const gridSections = useMemo(() => chosen.flatMap(c => c.sections.map((sec, g) => ({
    section_id: `${c.course_id}-${sec.section_code}`, group_label: labelsOf(c)[g],
    course_id: c.course_id, course_code: c.course_code, course_name: c.course_name,
    color: getCourseColor(c.course_id),
    slots: sec.slots.map((s, i) => ({ ...s, id: i, day_of_week: dayName(s.day_of_week) }))
  }))), [chosen])
  const clashKeys = useMemo(() => new Set(gridSections.filter(s => clashIds.has(s.course_id)).map(s => s.section_id)), [clashIds, gridSections])

  function toggle(o) {
    setError(null); setMsg(null)
    if (picked.includes(o.course_id)) { setPicked(p => p.filter(id => id !== o.course_id)); return }
    if (!canAdd) { setError(`No puedes sumar ${nameOf(o)}: marca antes «No lo llevo» en otro curso.`); return }
    const clash = clashOf(o)
    if (clash) { setError(`No puedes llevar ${nameOf(o)}. ${clash}`); return }
    setNoOther(false)
    setPicked(p => [...p, o.course_id])
    setShown(s => (s.includes(o.course_id) ? s : [...s, o.course_id]))
  }

  function toggleNoOther() {
    setError(null); setMsg(null)
    if (!noOther) { setPicked(locked.map(o => o.course_id)); setShown(locked.map(o => o.course_id)) }
    setNoOther(!noOther)
  }

  const setAnswer = (id, change) => {
    setMsg(null)
    setAnswers(a => ({ ...a, [id]: { ...a[id], ...change(a[id]) } }))
  }

  async function saveCredits() {
    setError(null); setMsg(null)
    const value = Number(credits)
    if (credits === '' || !Number.isInteger(value) || value < 0 || value > MAX_PERIOD_CREDITS) {
      setError(`Ingresa un número entero entre 0 y ${MAX_PERIOD_CREDITS}: es el máximo de créditos que se pueden aprobar en un ciclo.`)
      return
    }
    setSaving(true)
    try {
      await saveRound2Credits(period.id, value)
      setCycleFilter('')
      await load()
      setMsg('Créditos guardados. La lista ya corresponde a tu nuevo total.')
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  async function save() {
    setError(null); setMsg(null)
    if (tooMany) { setError(tooManyText(chosen.length, MAX)); return }
    for (const c of chosen) {
      const missing = answers[c.course_id].prerequisites.filter(p => p.declared_approved !== true)
      if (missing.length > 0) {
        setError(`Para llevar ${nameOf(c)} marca que ya aprobaste: ${missing.map(p => prettyCourseName(p.prerequisite_name) || p.prerequisite_code).join(', ')}.`)
        return
      }
    }
    setSaving(true)
    try {
      if (!await checkStage()) return
      await submitRound2(period.id, chosen.map(c => ({ course_id: c.course_id, ...answers[c.course_id] })))
      reloadDemand()
      await load()
      setMsg(chosen.length === 0
        ? 'Decisión guardada: no llevarás ningún curso.'
        : isChange && noOther ? `Decisión guardada: te quedas solo con ${namesOf(chosen)}.`
        : `Decisión guardada: ${namesOf(chosen)}.`)
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  /* Al marcar en la lista, el bloque de arriba crece: se corrige el desplazamiento
     para que el curso marcado no se mueva de su sitio. */
  const anchor = useRef(null)
  function toggleFromList(o, input) {
    anchor.current = { input, top: input.getBoundingClientRect().top }
    toggle(o)
  }
  useLayoutEffect(() => {
    const a = anchor.current
    anchor.current = null
    const scroller = a?.input.closest('.shell__content')
    if (scroller) scroller.scrollTop += a.input.getBoundingClientRect().top - a.top
  })

  // La barra del celular sale cuando el bloque de elegidos ya no se ve
  const [chosenEl, setChosenEl] = useState(null)
  const [chosenVisible, setChosenVisible] = useState(true)
  useEffect(() => {
    if (!chosenEl) return
    const io = new IntersectionObserver(([e]) => setChosenVisible(e.isIntersecting))
    io.observe(chosenEl)
    return () => io.disconnect()
  }, [chosenEl])

  // El horario tiene su propio desplazamiento: empieza en la primera clase, no a las 6:00
  const scheduleRef = useRef(null)
  useEffect(() => {
    const week = scheduleRef.current?.querySelector('.week__scroll')
    const tops = week ? [...week.querySelectorAll('.block')].map(b => b.offsetTop) : []
    if (tops.length > 0) week.scrollTop = Math.min(...tops) - 20
  }, [gridSections])

  if (busy) return <Spinner label="Cargando sondeo 2…" />

  const creditsField = (
    <div className="form-row">
      <label className="form-label" htmlFor="r2-credits">
        ¿Cuántos créditos esperas aprobar en el {EXPECTED_LAST_PERIOD_CODE}?
      </label>
      <div style={{ display: 'flex', gap: 8 }}>
        <input id="r2-credits" type="number" min="0" max={MAX_PERIOD_CREDITS} className="form-input"
          value={credits} disabled={!isOpen || saving} onChange={e => { setCredits(e.target.value); setMsg(null) }} />
        {isOpen && (!survey || credits !== String(survey.declared_recent_credits)) && (
          <Button variant="primary" disabled={saving} onClick={saveCredits}>
            {survey ? 'Guardar créditos' : 'Ver cursos'}
          </Button>
        )}
      </div>
      <span className="u-muted" style={{ fontSize: 12 }}>
        {record?.total_credits_approved != null &&
          `Se suman a los ${record.total_credits_approved} que ya tienes hasta el ${record.last_period_code ?? 'último ciclo registrado'}. `}
        Máximo {MAX_PERIOD_CREDITS}.
      </span>
    </div>
  )

  const renderOption = o => {
    const on = picked.includes(o.course_id)
    const isShown = expanded.includes(o.course_id)
    const hasSlots = o.sections.some(s => s.slots.length > 0)
    const clash = on ? null : clashOf(o)
    const disabled = !isOpen || saving || o.locked || isFixed(o) || clash || (!on && !canAdd)
    return (
      <div key={o.course_id} className={`round2-pick ${on ? 'is-on' : ''} ${disabled && !on ? 'is-off' : ''}`}>
        <label className="round2-pick__main">
          <input type="checkbox" checked={on} disabled={disabled} onChange={e => toggleFromList(o, e.currentTarget)} />
          <div className="round2-pick__body">
            <CourseTitle name={o.course_name} code={o.course_code} extra={[o.cycle != null && `Ciclo ${o.cycle}`, `${o.credits} créditos`, electiveLabel(o), isAdvance(o, relativeCycle) && 'Adelanto'].filter(Boolean).join(' · ')} />
            <PickInfo option={o} live={liveOf(o)} expanded={isShown} unsigned={isUnsigned(o)} canChange={isOpen} />
            {clash && <div className="course-pick__blocked">{clash}</div>}
          </div>
        </label>
        {hasSlots && (
          <button type="button" className="round2-pick__toggle" aria-expanded={isShown}
            onClick={() => setExpanded(x => (isShown ? x.filter(id => id !== o.course_id) : [...x, o.course_id]))}>
            {isShown ? 'Ocultar días y horas' : 'Ver días y horas'}
          </button>
        )}
        {on && !o.selected && answers[o.course_id].prerequisites.length > 0 && (
          <PrereqList prerequisites={answers[o.course_id].prerequisites} disabled={!isOpen || saving} selectedCodes={chosen.map(c => c.course_code)}
            onChange={(pid, ok) => setAnswer(o.course_id, a => ({
              prerequisites: a.prerequisites.map(p => (p.prerequisite_id === pid ? { ...p, declared_approved: ok } : p))
            }))} />
        )}
      </div>
    )
  }

  return (
    <div className="plan">
      {isChange ? (
        <div className="alert alert--info">
          {answeredChange ? <><strong>Tu decisión ya está guardada.</strong> Puedes cambiarla{closesAt && <> hasta el <strong>{fmt(closesAt)}</strong></>}.</> : <>
            <strong>Plazo para cambiar de curso.</strong> Un curso que elegiste no se abre este verano.
            Puedes pasar a otro que sí se abre o decidir que no llevas {locked.length > 0 ? 'otro' : 'ninguno'}{closesAt && <>, hasta el <strong>{fmt(closesAt)}</strong></>}.
            {locked.length > 0 && ' Lo demás que elegiste se mantiene.'}
          </>}
        </div>
      ) : isOpen ? (
        <div className="alert alert--info">
          <strong>Sondeo 2.</strong> Decide de nuevo qué cursos llevarás: también puedes elegir uno que no marcaste antes. {limitText(MAX, options, relativeCycle)} Marca si llevas o no cada uno.
          El docente, el horario y el precio aparecen a medida que estén disponibles. Al cerrar, no se abren los cursos que no lleguen al mínimo, salvo los que tienen carta. Después confirmarás o descartarás los que se abran y enviarás un formulario con tu consentimiento de pago firmado.
          {closesAt && !isPast && <> Cierra el <strong>{fmt(closesAt)}</strong>.</>}
          {isPast && <> <strong>Sigue abierto: pronto se anunciará la nueva fecha de cierre.</strong></>}
          {' '}Si un curso que elegiste no se abre y otros sí, tendrás un plazo corto para cambiarlo: SICHA te avisará.
        </div>
      ) : (
        <div className="alert alert--info">
          <strong>El sondeo 2 ya cerró.</strong> Puedes ver tu decisión, pero no cambiarla. Falta confirmar qué cursos se abren: SICHA te avisará.
          {' '}Si el tuyo no se abre y otros sí, tendrás un plazo corto para cambiarlo.
        </div>
      )}
      {isChange && !isOpen && <div className="alert alert--warning">El plazo ya cerró. Puedes ver tu decisión, pero no cambiarla.</div>}
      {!answeredChange && <DiscardedNotice courses={notOpen} hint={!isChange && isOpen ? 'Puedes elegir otro de la lista.' : undefined} />}
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {msg && <div className="alert alert--success" role="status">{msg}</div>}

      {!needsCredits && options.length > 0 && (
        <CommitmentCharts single rows={demand.filter(d => options.some(o => o.course_id === d.course_id
          && (o.course_status === 'confirmado' || (o.course_status === 'en_sondeo' && d.interested > 0))))} />
      )}

      {needsCredits ? (
        <Card title="Antes de ver los cursos">{creditsField}</Card>
      ) : (
        <div className="round2__grid">
          <div className="plan__side">
            {(isChange || options.length > 0) && (
              <div ref={setChosenEl} className="chosen">
              <ChosenCourses max={MAX} disabled={!isOpen || saving}
                count={chosen.length} items={shown.map(id => options.find(o => o.course_id === id)).filter(Boolean).map(c => ({
                  course: c, live: liveOf(c), takes: picked.includes(c.course_id),
                  isFixed: isFixed(c), isUnsigned: isUnsigned(c),
                  canChange: !c.locked && !isFixed(c),
                  needsPrereqs: isOpen && picked.includes(c.course_id) && answers[c.course_id].prerequisites.some(p => p.declared_approved !== true)
                }))}
                onToggle={toggle}>
                {isOpen && tooMany && <div className="alert alert--warning">{tooManyText(chosen.length, MAX)}</div>}
                {chosen.length === 0 && <p>{undecided ? 'Elige otro curso o marca que no llevarás ninguno.' : 'No llevarás ningún curso.'}</p>}
                {isChange && chosen.length > 0 && noOther && <p>No llevarás otro curso.</p>}
                {chosen.length > 0 && undecided && <p>Elige otro curso o marca que no llevarás otro.</p>}
                <Button variant="primary" disabled={!isOpen || saving || undecided || !hasChanges} onClick={save} style={{ width: '100%' }}>
                  {saving ? 'Guardando…' : 'Guardar mi decisión'}
                </Button>
                {isChange && (
                  <p className="u-muted" style={{ fontSize: 12, margin: '8px 0 0' }}>
                    {survey?.change_confirmed_at
                      ? `Respondiste el ${fmt(survey.change_confirmed_at)}. ${isOpen ? 'Puedes cambiar de idea hasta el cierre del plazo.' : ''}`
                      : isOpen && `Si no respondes, te quedas ${locked.length > 0 ? 'solo con lo demás que elegiste' : 'sin ningún curso'}.`}
                  </p>
                )}
                {!isChange && (
                  <p className="u-muted" style={{ fontSize: 12, margin: '8px 0 0' }}>
                    {survey?.final_confirmed_at
                      ? `Respondiste el ${fmt(survey.final_confirmed_at)}. ${isOpen ? 'Puedes cambiarla hasta el cierre.' : ''}`
                      : picked.length > 0 && (isOpen ? 'Si no cambias nada, sigues contando en estos cursos: no tienes que guardar.' : 'No respondiste: sigues contando en los cursos que elegiste en el sondeo 1.')}
                  </p>
                )}
              </ChosenCourses>
              </div>
            )}

            <Card title={isChange ? 'Cursos que sí se abren' : isOpen ? 'Elige tus cursos' : 'Cursos del sondeo 2'}>
              {!isChange && !historyIncludesCurrent && creditsField}
              {!isChange && options.length > 0 && (
                <CycleFilter courses={options} value={cycleFilter} onChange={setCycleFilter} />
              )}
              {!isChange && isOpen && survey && !survey.final_confirmed_at && options.length > 0 && (
                <p className="u-muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
                  {picked.length > 0
                    ? 'Ya está marcado lo que elegiste en el sondeo 1. Si marcas «No lo llevo» y guardas, dejas de contar en ese curso.'
                    : notOpen.length > 0 && 'No tienes ninguno marcado porque lo que elegiste en el sondeo 1 no se abre.'}
                </p>
              )}
              {!isChange && options.length === 0 && (
                <EmptyState icon="☀️" title="No hay cursos para tu ciclo"
                  description="Ningún curso de verano corresponde a tu ciclo o plan de estudios." />
              )}
              {GROUPS.map(group => {
                const list = options.filter(o => o.course_status === group.status && matchesCycle(o, cycleFilter))
                if (list.length === 0) return null
                return (
                  <section key={group.status} className="round2-group">
                    {!isChange && <h3>{group.title}</h3>}
                    {!isChange && group.hint && <p className="u-muted">{group.hint}</p>}
                    {list.map(renderOption)}
                  </section>
                )
              })}
              {isChange && (
                <div className={`round2-pick ${noOther ? 'is-on' : ''}`}>
                  <label className="round2-pick__main">
                    <input type="checkbox" checked={noOther} disabled={!isOpen || saving} onChange={toggleNoOther} />
                    <div className="round2-pick__body">
                      <strong>{noOtherLabel}</strong>
                      <span className="u-muted">{locked.length > 0
                        ? `Te quedas solo con ${namesOf(locked)}.`
                        : 'Este verano no llevarás cursos.'}</span>
                    </div>
                  </label>
                </div>
              )}
              {options.some(o => o.course_status === 'confirmado' && liveOf(o).price_per_student != null) && (
                <p className="u-muted" style={{ fontSize: 12, margin: 0 }}>
                  El precio se calcula con los alumnos que hay ahora: baja si se suman más y sube si alguno se va o si se abre un segundo grupo.
                </p>
              )}
            </Card>
          </div>

          <div className="plan__side round2__schedule" ref={scheduleRef}>
            {options.length > 0 && (
              <Card title="Horario de lo que elegiste">
                {clashIds.size > 0 && <div className="alert alert--warning">Se cruzan: {chosen.filter(c => clashIds.has(c.course_id)).map(nameOf).join(', ')}. Tendrás clases a la misma hora.</div>}
                {chosen.length === 0
                  ? <p className="u-muted" style={{ margin: 0 }}>Cuando elijas un curso, su horario aparece aquí.</p>
                  : gridSections.every(s => s.slots.length === 0)
                    ? <p className="u-muted" style={{ margin: 0 }}>Lo que elegiste todavía no tiene horario. Aparecerá aquí cuando la secretaría lo comparta.</p>
                    : <WeekGrid sections={gridSections} conflictKeys={clashKeys} />}
              </Card>
            )}
          </div>
          {!chosenVisible && chosen.length > 0 && (
            <ChosenBar courses={chosen} max={MAX}
              onGo={() => chosenEl.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
          )}
        </div>
      )}
    </div>
  )
}
