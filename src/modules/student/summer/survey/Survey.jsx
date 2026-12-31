import { useEffect, useMemo, useState } from 'react'
import {
  getCoursesForStudent,
  getMyAcademicContext,
  getStudentCreditsRecord,
  getSurvey,
  getSurveyCourseFlags,
  getLetterCourseIds,
  saveSurveyCredits,
  submitSurvey,
  removeSurveyCourse
} from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import LoadError from '../../../../components/LoadError'
import SurveyCourseCard from './SurveyCourseCard'
import CycleFilter, { matchesCycle } from '../shared/CycleFilter'
import DiscardedNotice from '../shared/DiscardedNotice'
import DemandPanel from '../shared/DemandPanel'
import CourseCounter from '../shared/CourseCounter'
import { advanceClash, isAdvance, limitText, tooManyText } from '../shared/courseLimits'
import { prereqClash } from '../shared/prereqClash'
import LetterTag from '../../../../components/LetterTag'
import CourseTitle from '../../../../components/CourseTitle'
import { prettyCourseName } from '../../../../shared/courseName'
import { DEFAULT_SUMMER_COURSES, EXPECTED_LAST_PERIOD_CODE, MAX_PERIOD_CREDITS } from '../constants'

export default function Survey({ period, profile, checkStage }) {
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [loadError, setLoadError] = useState(null)   // sin los datos guardados no se muestra el formulario
  const [attempt, setAttempt]     = useState(0)
  const [saved, setSaved]     = useState(false)

  // Estado del cuestionario de créditos
  const [creditsRecord, setCreditsRecord]       = useState(null)
  const [credits, setCredits]                   = useState('')
  const [savedCredits, setSavedCredits]         = useState('')   // último valor guardado en la base
  const [creditsConfirmed, setCreditsConfirmed] = useState(false)
  const [savingCredits, setSavingCredits]       = useState(false)
  const [creditsNotice, setCreditsNotice]       = useState(null)

  // Estado del formulario de cursos
  const [allCourses, setAllCourses]                 = useState([])
  const [relativeCycle, setRelativeCycle]           = useState(null)
  const [discarded, setDiscarded]                   = useState([])   // elegidos que el admin descartó
  const [letters, setLetters]                       = useState(new Set())   // se abren con carta
  const [savedIds, setSavedIds]                     = useState([])   // cursos ya guardados en la base
  const [unsignedIds, setUnsignedIds]               = useState([])   // guardados, con carta y sin figurar en ella
  const [cycleFilter, setCycleFilter]               = useState('')
  const [selected, setSelected]                     = useState([])
  const [loadingPrereqs, setLoadingPrereqs]         = useState(new Set())
  const [locked, setLocked]                         = useState(false)
  const [votes, setVotes]                           = useState(0)    // votos guardados aquí: refrescan la demanda
  const [hasPersistedSurvey, setHasPersistedSurvey] = useState(false)

  const isOpen = period.current_state === 'sondeo_abierto'
  // Fecha anunciada: si ya pasó, el sondeo sigue abierto hasta que el administrador lo cierre
  const announced = period.survey_closes_at && new Date(period.survey_closes_at) > new Date() ? period.survey_closes_at : null
  const MAX = period.max_courses_per_student ?? DEFAULT_SUMMER_COURSES
  const historyIncludesCurrent = creditsRecord?.last_period_code === EXPECTED_LAST_PERIOD_CODE
  const canEditCredits = isOpen && !historyIncludesCurrent

  // Los cursos y el ciclo relativo salen de los créditos ya guardados
  const loadCourses = () => Promise.all([getCoursesForStudent({ periodId: period.id }), getMyAcademicContext(period.id)])

  /* -----------------------------------------------------------
   * Carga inicial
   * ----------------------------------------------------------- */
  useEffect(() => {
    let mounted = true

    ;(async () => {
      try {
        if (!profile?.school_id) {
          setError('Tu perfil no tiene una escuela asignada. Pide al tercio estudiantil que la registre.')
          return
        }

        const [baseRecord, existing, flags] = await Promise.all([
          getStudentCreditsRecord(profile.code),
          getSurvey(profile.id, period.id),
          getSurveyCourseFlags(period.id)
        ])

        if (!mounted) return

        setCreditsRecord(baseRecord)
        const dropped = (existing?.survey_courses ?? [])
          .filter(sc => !sc.withdrawn && flags.discarded.has(sc.course_id))
          .map(sc => ({ course_id: sc.course_id, course_code: sc.courses?.code, course_name: sc.courses?.name }))
        setDiscarded(dropped)
        setLetters(flags.letters)

        const hasSavedCredits     = existing != null
        const lastMatchesCurrent  = baseRecord?.last_period_code === EXPECTED_LAST_PERIOD_CODE
        const alreadyConfirmed    = hasSavedCredits || lastMatchesCurrent

        setCreditsConfirmed(alreadyConfirmed)

        if (hasSavedCredits) {
          setCredits(String(existing.credits_approved))
          setSavedCredits(String(existing.credits_approved))
        } else if (lastMatchesCurrent) {
          setCredits('0')
          setSavedCredits('0')
        }

        if (alreadyConfirmed) {
          const [courses, context] = await loadCourses()
          if (!mounted) return
          setRelativeCycle(context?.relative_cycle ?? null)
          setAllCourses(courses)

          if (existing?.survey_courses?.length) {
            const inPlan = new Map(courses.map(c => [c.course_id, c]))
            const mapped = existing.survey_courses.filter(sc => !dropped.some(d => d.course_id === sc.course_id)).map(sc => ({
              course: {
                course_id:     sc.courses.id,
                course_code:   sc.courses.code,
                course_name:   sc.courses.name,
                credits:       sc.courses.credits,
                cycle_in_plan: inPlan.get(sc.courses.id)?.cycle_in_plan ?? null,
                course_type:   inPlan.get(sc.courses.id)?.course_type
              },
              commitment: sc.commitment,
              prerequisites: (sc.survey_course_prerequisites ?? []).map(p => ({
                prerequisite_id:   p.prerequisite_id,
                prerequisite_code: p.prerequisite?.code ?? '',
                prerequisite_name: p.prerequisite?.name ?? '',
                declared_approved: p.declared_approved
              }))
            }))
            setSelected(mapped)
            setSavedIds(mapped.map(m => m.course.course_id))
            setUnsignedIds(existing.survey_courses.filter(sc => sc.signature_pending).map(sc => sc.course_id))
            setLocked(mapped.length > 0)
          }

          if (existing) setHasPersistedSurvey(true)
        }
      } catch (e) {
        if (mounted) setLoadError(e.message)
      } finally {
        if (mounted) setLoading(false)
      }
    })()

    return () => { mounted = false }
  }, [period.id, profile?.id, profile?.school_id, profile?.code, attempt])

  /* -----------------------------------------------------------
   * Confirmar créditos
   * ----------------------------------------------------------- */
  function parseCredits() {
    const value = Number(credits)
    if (credits === '' || !Number.isInteger(value) || value < 0 || value > MAX_PERIOD_CREDITS) {
      setError(`En un ciclo se pueden aprobar como máximo ${MAX_PERIOD_CREDITS} créditos. Ingresa un número entero entre 0 y ${MAX_PERIOD_CREDITS}.`)
      return null
    }
    return value
  }

  async function handleConfirmCredits() {
    setError(null)
    const value = parseCredits()
    if (value === null) return

    try {
      await saveSurveyCredits(period.id, value)
      setSavedCredits(String(value))
      setCreditsConfirmed(true)

      const [courses, context] = await loadCourses()
      setRelativeCycle(context?.relative_cycle ?? null)
      setAllCourses(courses)
    } catch (e) {
      setError(e.message)
    }
  }

  /* Corregir los créditos mientras el sondeo está abierto. Si un curso ya guardado
   * deja de corresponder al alumno, la base rechaza el cambio y dice cuál quitar. */
  async function handleUpdateCredits() {
    setError(null)
    setCreditsNotice(null)
    const value = parseCredits()
    if (value === null) return

    setSavingCredits(true)
    try {
      await saveSurveyCredits(period.id, value)
      setSavedCredits(String(value))

      const [courses, context] = await loadCourses()
      setRelativeCycle(context?.relative_cycle ?? null)
      const available = new Set(courses.map(c => c.course_id))
      const dropped = selected.filter(s => !available.has(s.course.course_id))
      setAllCourses(courses)
      setCycleFilter('')
      if (dropped.length > 0) {
        setSelected(sel => sel.filter(s => available.has(s.course.course_id)))
      }
      setCreditsNotice(
        'Créditos actualizados. La lista de cursos ya corresponde a tu nuevo total.' +
        (dropped.length > 0
          ? ` Se quitó de tu selección: ${dropped.map(s => prettyCourseName(s.course.course_name)).join(', ')}.`
          : '')
      )
    } catch (e) {
      setError(e.message)
    } finally {
      setSavingCredits(false)
    }
  }

  /* -----------------------------------------------------------
   * Filtros y helpers
   * ----------------------------------------------------------- */
  const filteredCourses = useMemo(() => allCourses.filter(c => matchesCycle(c, cycleFilter)), [allCourses, cycleFilter])

  const isSelected = (courseId) =>
    selected.some(s => s.course.course_id === courseId)

  // 'fixed': está en la carta y no puede quitarlo. 'unsigned': falta en ella. 'new': todavía no lo guarda
  const letterStatus = (courseId) =>
    unsignedIds.includes(courseId) ? 'unsigned' : letters.has(courseId) && savedIds.includes(courseId) ? 'fixed' : 'new'

  const isFull = selected.length >= MAX
  const tooMany = selected.length > MAX   // guardó 3 cuando el límite era por créditos

  const selectedCodes = useMemo(
    () => selected.map(s => s.course.course_code),
    [selected]
  )

  // Motivo por el que no se puede sumar a lo elegido: uno es prerrequisito del otro, o ya adelanta un curso
  const clashOf = (course) => prereqClash(course, selected.map(s => ({
    course_code: s.course.course_code, course_name: s.course.course_name, prerequisites: s.prerequisites
  }))) ?? advanceClash(course, selected.map(s => s.course), relativeCycle)

  /* -----------------------------------------------------------
   * Selección de cursos
   * ----------------------------------------------------------- */
  async function toggleCourse(course) {
    if (!isOpen) return
    // Con el sondeo guardado no se desmarca aquí (se usa "Quitar"),
    // pero sí se puede agregar otro curso si no llegó al máximo.
    if (locked && (isSelected(course.course_id) || isFull)) return

    if (isSelected(course.course_id)) {
      setSelected(sel => sel.filter(s => s.course.course_id !== course.course_id))
      setError(null)
      return
    }

    if (isFull) {
      setError(`En verano puedes llevar como máximo ${MAX} cursos.`)
      return
    }

    const clash = clashOf(course)
    if (clash) {
      setError(`No puedes llevar ${prettyCourseName(course.course_name)}. ${clash}`)
      return
    }

    setError(null)
    setLoadingPrereqs(prev => new Set(prev).add(course.course_id))

    try {
      const prereqs = course.prerequisites ?? []
      setLocked(false)
      setSaved(false)
      setSelected(sel => [...sel, {
        course,
        commitment: null,
        prerequisites: prereqs.map(p => ({
          prerequisite_id:   p.prerequisite_id,
          prerequisite_code: p.prerequisite_code,
          prerequisite_name: p.prerequisite_name,
          declared_approved: null
        }))
      }])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoadingPrereqs(prev => {
        const next = new Set(prev)
        next.delete(course.course_id)
        return next
      })
    }
  }

  // Se puede cambiar aunque el sondeo ya esté guardado: solo hay que volver a guardar
  function updateCommitment(courseId, commitment) {
    setError(null)
    setLocked(false)
    setSaved(false)
    setSelected(sel => sel.map(s => (s.course.course_id === courseId ? { ...s, commitment } : s)))
  }

  // Igual que «sí o sí»: se puede marcar con el sondeo guardado y hay que volver a guardar
  function updatePrerequisite(courseId, prereqId, approved) {
    setError(null)

    if (approved && isSelected(prereqId)) {
      const prereqInfo = selected
        .find(s => s.course.course_id === courseId)
        ?.prerequisites.find(p => p.prerequisite_id === prereqId)

      setError(
        `No puedes declarar ${prereqInfo?.prerequisite_code ?? 'ese prerrequisito'} ` +
        `como aprobado porque también lo tienes seleccionado como curso a llevar.`
      )
      return
    }

    setLocked(false)
    setSaved(false)
    setSelected(sel => sel.map(s => {
      if (s.course.course_id !== courseId) return s
      return {
        ...s,
        prerequisites: s.prerequisites.map(p =>
          p.prerequisite_id === prereqId
            ? { ...p, declared_approved: approved }
            : p
        )
      }
    }))
  }

  /* -----------------------------------------------------------
   * Quitar curso (activo incluso en estado bloqueado)
   * ----------------------------------------------------------- */
  async function handleRemoveCourse(course) {
    setError(null)
    try {
      if (hasPersistedSurvey) {
        await removeSurveyCourse(period.id, course.course_id)
        setVotes(v => v + 1)
        setSavedIds(ids => ids.filter(id => id !== course.course_id))
        setUnsignedIds(ids => ids.filter(id => id !== course.course_id))
      }
      setSelected(sel => sel.filter(s => s.course.course_id !== course.course_id))
      setLocked(false)
      setSaved(false)
    } catch (e) {
      setError(e.message)
    }
  }

  /* -----------------------------------------------------------
   * Guardar sondeo
   * ----------------------------------------------------------- */
  async function onSave() {
    setError(null)
    setSaved(false)

    try {
      if (selected.length === 0) {
        throw new Error('Selecciona al menos un curso')
      }
      if (tooMany) throw new Error(tooManyText(selected.length, MAX))

      for (const s of selected) {
        if (!s.commitment) {
          throw new Error(`Marca si llevarás ${prettyCourseName(s.course.course_name)} sí o sí o si es opcional.`)
        }
        const pending = s.prerequisites.filter(p => p.declared_approved !== true)
        if (pending.length > 0) {
          throw new Error(
            `Debes declarar que aprobaste todos los prerrequisitos de ${s.course.course_name}: ` +
            pending.map(p => p.prerequisite_code).join(', ')
          )
        }
      }

      for (const s of selected) {
        for (const p of s.prerequisites) {
          if (p.declared_approved && selectedCodes.includes(p.prerequisite_code)) {
            throw new Error(
              `Conflicto: ${s.course.course_code} tiene como prerrequisito a ` +
              `${p.prerequisite_code}, que también está en tu selección.`
            )
          }
        }
      }

      const payload = selected.map((s, i) => ({
        course_id:    s.course.course_id,
        position:     i + 1,
        commitment:   s.commitment,
        prerequisites: s.prerequisites.map(p => ({
          prerequisite_id:   p.prerequisite_id,
          declared_approved: p.declared_approved === true
        }))
      }))

      if (!await checkStage()) return
      await submitSurvey({
        periodId: period.id,
        credits: Number(savedCredits),
        courses: payload
      })

      // Un curso con carta recién elegido queda pendiente. Si esta lectura falla, el sondeo igual ya se guardó
      const [after, withLetter] = await Promise.all([getSurvey(profile.id, period.id), getLetterCourseIds(period.id)]).catch(() => [])
      if (after) {
        setLetters(withLetter)
        setUnsignedIds(after.survey_courses.filter(sc => sc.signature_pending).map(sc => sc.course_id))
      }

      setSaved(true)
      setSavedIds(selected.map(s => s.course.course_id))
      setVotes(v => v + 1)
      setLocked(true)
      setHasPersistedSurvey(true)
    } catch (e) {
      setError(e.message)
    }
  }

  /* -----------------------------------------------------------
   * Render
   * ----------------------------------------------------------- */
  if (loading) return <Spinner label="Cargando sondeo…" />
  if (loadError) {
    return <LoadError message={loadError} onRetry={() => { setLoadError(null); setLoading(true); setAttempt(n => n + 1) }} />
  }

  /* Fase 1: pregunta de créditos */
  if (!creditsConfirmed) {
    return (
      <div className="summer__grid summer__grid--single">
        <div>
          <Card title="Sondeo 1 del ciclo de verano">
          {isOpen && announced && (
            <div className="alert alert--info">
              Puedes cambiar tu elección hasta el{' '}
              <strong>{new Date(announced).toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' })}</strong>
            </div>
          )}
            {!isOpen && (
              <div className="alert alert--warning">
                El sondeo no está abierto.
              </div>
            )}

            <div className="alert alert--info">
              El {EXPECTED_LAST_PERIOD_CODE} todavía no termina, así que tus créditos de este
              ciclo aún no están registrados. Dinos cuántos esperas aprobar para mostrarte
              los cursos que puedes llevar.
            </div>

            <div className="form-row">
              <label className="form-label" htmlFor="expected-credits">
                ¿Cuántos créditos esperas aprobar en el {EXPECTED_LAST_PERIOD_CODE}?
              </label>
              <input
                id="expected-credits"
                type="number"
                min="0"
                max={MAX_PERIOD_CREDITS}
                className="form-input"
                value={credits}
                onChange={e => setCredits(e.target.value)}
                disabled={!isOpen}
                autoFocus
              />
              {creditsRecord?.total_credits_approved != null && (
                <span className="u-muted" style={{ fontSize: 12 }}>
                  Créditos aprobados hasta {creditsRecord.last_period_code ?? '—'}: {' '}
                  <strong>{creditsRecord.total_credits_approved}</strong>
                  {credits !== '' && Number(credits) >= 0 && (
                    <>
                      {' '}+ {Number(credits)} del {EXPECTED_LAST_PERIOD_CODE} ={' '}
                      <strong>{creditsRecord.total_credits_approved + Number(credits)}</strong>
                    </>
                  )}
                </span>
              )}
              <span className="u-muted" style={{ fontSize: 11 }}>
                Cuenta solo los cursos del {EXPECTED_LAST_PERIOD_CODE} que crees que vas a aprobar (máximo {MAX_PERIOD_CREDITS} créditos).
                Con la suma calculamos tu ciclo relativo. Podrás corregirlo hasta que cierre el sondeo.
              </span>
            </div>

            {error && <div className="alert alert--error">{error}</div>}

            <Button
              variant="primary"
              onClick={handleConfirmCredits}
              disabled={!isOpen}
              style={{ width: '100%' }}
            >
              Confirmar y ver cursos
            </Button>
          </Card>
        </div>

        <aside className="summer__demand-wide">
          <DemandPanel periodId={period.id} schoolId={profile?.school_id} refreshKey={votes} />
        </aside>
      </div>
    )
  }

  /* Fase 2: selección de cursos */
  return (
    <div className="summer__grid">
      <div>
        <Card title="Sondeo 1 del ciclo de verano">
          {isOpen && announced && (
            <div className="alert alert--info">
              Puedes cambiar tu elección hasta el{' '}
              <strong>{new Date(announced).toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' })}</strong>
            </div>
          )}
          {!isOpen && (
            <div className="alert alert--warning">
              El sondeo no está abierto. Puedes revisar tu registro, pero no editarlo.
            </div>
          )}

          {/* Créditos esperados: se pueden corregir mientras el sondeo esté abierto */}
          <div className="form-row">
            <label className="form-label" htmlFor="expected-credits">
              Créditos que esperas aprobar en el {EXPECTED_LAST_PERIOD_CODE}
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="expected-credits"
                type="number"
                min="0"
                max={MAX_PERIOD_CREDITS}
                className="form-input"
                value={credits}
                onChange={e => { setCredits(e.target.value); setCreditsNotice(null) }}
                disabled={!canEditCredits || savingCredits}
              />
              {canEditCredits && credits !== savedCredits && (
                <Button size="sm" variant="primary" disabled={savingCredits} onClick={handleUpdateCredits}>
                  {savingCredits ? 'Guardando…' : 'Guardar créditos'}
                </Button>
              )}
            </div>
            <span className="u-muted" style={{ fontSize: 12 }}>
              {historyIncludesCurrent
                ? `Tu historial ya incluye ${EXPECTED_LAST_PERIOD_CODE}. No se requiere declarar más.`
                : isOpen
                  ? `Máximo ${MAX_PERIOD_CREDITS}. Puedes corregirlo hasta que cierre el sondeo.`
                  : 'El sondeo no está abierto: ya no se puede cambiar.'}
            </span>
            {creditsNotice && <div className="alert alert--info" role="status">{creditsNotice}</div>}
          </div>

          <DiscardedNotice courses={discarded} hint={isOpen ? 'Puedes elegir otro de la lista.' : 'Podrás elegir otro en el sondeo 2.'} />

          <CycleFilter courses={allCourses} value={cycleFilter} onChange={setCycleFilter} disabled={locked && isFull} />

          {/* Contador */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
            <CourseCounter count={selected.length} max={MAX} />
            {locked && !tooMany && (
              <span className="u-muted" style={{ fontSize: 12 }}>
                {isFull
                  ? 'Sondeo guardado. Quita un curso para elegir otro.'
                  : 'Sondeo guardado. Puedes agregar otro curso o quitar uno para cambiarlo.'}
              </span>
            )}
          </div>

          {isOpen && (
            <p className="u-muted" style={{ fontSize: 13, margin: '0 0 12px' }}>
              {limitText(MAX, allCourses, relativeCycle)}
            </p>
          )}
          {isOpen && tooMany && <div className="alert alert--warning">{tooManyText(selected.length, MAX)}</div>}

          {error && <div className="alert alert--error">{error}</div>}
          {saved && <div className="alert alert--success">Sondeo guardado correctamente.</div>}

          {/* Lista de cursos */}
          <div style={{ maxHeight: 420, overflow: 'auto', paddingRight: 4 }}>
            {filteredCourses.map(course => {
              const picked      = isSelected(course.course_id)
              const loadingThis = loadingPrereqs.has(course.course_id)
              const clash       = picked ? null : clashOf(course)
              const disabled    = !isOpen || (picked && (locked || letterStatus(course.course_id) === 'fixed')) || loadingThis || clash ||
                                  (isFull && !picked)
              return (
                <label
                  key={course.course_id}
                  className="course-pick"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    cursor: !disabled ? 'pointer' : 'not-allowed',
                    opacity: disabled && !picked ? .55 : 1
                  }}
                >
                  <input
                    type="checkbox"
                    checked={picked}
                    disabled={disabled}
                    onChange={() => toggleCourse(course)}
                  />
                  <div style={{ flex: 1 }}>
                    <div className="course-pick__title">
                      <CourseTitle inline name={course.course_name} code={course.course_code} />
                      {letters.has(course.course_id) && <> <LetterTag>Se abre con carta</LetterTag></>}
                      {isAdvance(course, relativeCycle) && (
                        <span className="course-tag is-elective" style={{ marginLeft: 8 }}>Adelanto</span>
                      )}
                      {course.course_type === 'electivo' && (
                        <span className="course-tag is-elective" style={{ marginLeft: 8 }}>Electivo</span>
                      )}
                      {course.course_type === 'electivo_complementario' && (
                        <span className="course-tag is-complementary" style={{ marginLeft: 8 }}>Electivo complementario</span>
                      )}
                    </div>
                    <div className="course-pick__code">
                      {course.cycle_in_plan != null
                        ? `Ciclo ${course.cycle_in_plan}`
                        : 'Sin ciclo asignado'}
                      {' · '}{course.credits} créditos
                    </div>
                    {clash && <div className="course-pick__blocked">{clash}</div>}
                  </div>
                  {loadingThis && (
                    <span className="u-muted" style={{ fontSize: 11 }}>cargando…</span>
                  )}
                </label>
              )
            })}
            {filteredCourses.length === 0 && (
              <div className="u-muted" style={{ padding: 20, textAlign: 'center' }}>
                No hay cursos para los filtros seleccionados
              </div>
            )}
          </div>
        </Card>
      </div>

      {/* Panel derecho */}
      <aside>
        <Card title="Tus cursos elegidos">
          {selected.length === 0 && (
            <div className="u-muted" style={{ fontSize: 13 }}>
              Elige tus cursos y marca si cada uno lo llevas sí o sí o si es opcional. Los dos cuentan para el mínimo.
            </div>
          )}

          {selected.map(s => (
            <SurveyCourseCard
              key={s.course.course_id}
              data={s}
              isOpen={isOpen}
              hasLetter={letters.has(s.course.course_id)}
              letterStatus={letterStatus(s.course.course_id)}
              canRemove={isOpen}            // ← botón "Quitar" siempre visible si el sondeo está abierto
              selectedCodes={selectedCodes}
              onChangePrereq={(prereqId, approved) =>
                updatePrerequisite(s.course.course_id, prereqId, approved)
              }
              onCommit={value => updateCommitment(s.course.course_id, value)}
              onRemove={() => handleRemoveCourse(s.course)}
            />
          ))}

          {selected.length > 0 && (
            <Button
              variant="primary"
              onClick={onSave}
              disabled={!isOpen || locked}
              style={{ width: '100%', marginTop: 12 }}
            >
              {locked ? 'Sondeo guardado' : 'Guardar sondeo'}
            </Button>
          )}
        </Card>

      </aside>

      <section className="summer__demand-wide">
        <DemandPanel periodId={period.id} schoolId={profile?.school_id} refreshKey={votes} />
      </section>
    </div>
  )
}
