import { useEffect, useMemo, useState } from 'react'
import { Link, useOutletContext } from 'react-router-dom'
import {
  getMyRegularSections,
  getMyDispersion,
  getSavedSchedule,
  saveStudentSchedule
} from '../../../services/schedules.service'
import { useAuth } from '../../../hooks/useAuth'
import { detectConflicts } from '../../../shared/schedule/conflicts'
import { getCourseColor } from '../../../shared/schedule/colors'
import WeekGrid from '../../../components/schedule/WeekGrid'
import SectionPicker from './SectionPicker'
import ChangePopover from './ChangePopover'
import { getMyChangeRequests } from '../../../services/regular.service'
import { DAY_NAMES } from '../../../shared/schedule/days'
import { prettyCourseName } from '../../../shared/courseName'
import { EnrollmentNotice } from '../summer/official/OfficialEnrollment'
import ConflictReport from '../../../components/schedule/ConflictReport'
import Button from '../../../components/Button'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import './schedules.css'

export default function SchedulePage({ periodId: propPeriodId }) {
  const outlet = useOutletContext?.() ?? {}
  const periodId = propPeriodId ?? outlet.period?.id

  const { profile } = useAuth()
  const [sections, setSections] = useState([])
  const [picked, setPicked]     = useState(new Set())
  const [saved, setSaved]       = useState(null)
  const [busy, setBusy]         = useState(true)
  const [saving, setSaving]     = useState(false)
  const [error, setError]       = useState(null)
  const [successMsg, setSuccessMsg] = useState(null)
  const [cycle, setCycle] = useState('')
  const [disp, setDisp] = useState(null)
  const [pop, setPop] = useState(null)
  const [accepted, setAccepted] = useState([])   // pedidos aceptados que aún no se ven en el horario

  // Cargar secciones + horario guardado
  useEffect(() => {
    if (!periodId) return
    let mounted = true
    ;(async () => {
      setBusy(true)
      try {
        const [secs, sv, dp] = await Promise.all([
          getMyRegularSections(periodId),
          getSavedSchedule(profile.id, periodId),
          getMyDispersion(periodId).catch(() => null)
        ])
        getMyChangeRequests(periodId)
          .then(rs => mounted && setAccepted(rs.filter(r => r.status === 'aprobada' && !r.is_applied)))
          .catch(() => {})
        if (!mounted) return
        setDisp(dp)
        setSections(secs)
        setSaved(sv)
        setPicked(new Set(sv?.sectionIds ?? []))
      } catch (e) {
        setError(e.message)
      } finally {
        if (mounted) setBusy(false)
      }
    })()
    return () => { mounted = false }
  }, [periodId, profile?.id])

  // Colores estables por curso
  const sectionsWithColor = useMemo(() => {
    return sections.map(s => ({
      ...s,
      color: getCourseColor(s.course_id)
    }))
  }, [sections])

  const cycles = useMemo(
    () => [...new Set(sections.map(s => s.cycle ?? 0))].sort((a, b) => a - b),
    [sections]
  )
  const visibleSections = useMemo(
    () => cycle === '' ? sectionsWithColor
      : sectionsWithColor.filter(s => String(s.cycle ?? 0) === cycle),
    [sectionsWithColor, cycle, disp]
  )

  const pickedSections = useMemo(
    () => sectionsWithColor.filter(s => picked.has(s.section_id)),
    [sectionsWithColor, picked]
  )

  const analysis = useMemo(
    () => detectConflicts(pickedSections),
    [pickedSections]
  )

  // Secciones con conflicto (para resaltar en la rejilla)
  const conflictSectionIds = useMemo(() => {
    const s = new Set()
    analysis.conflicts.forEach(c => {
      // c.a y c.b no tienen sectionId aquí, pero sí en el array orig.
      // Usamos las parejas por curso+sección:
      pickedSections.forEach(sec => {
        if (sec.course_code === c.a.course && sec.section_code === c.a.section) s.add(sec.section_id)
        if (sec.course_code === c.b.course && sec.section_code === c.b.section) s.add(sec.section_id)
      })
    })
    return s
  }, [analysis.conflicts, pickedSections])

  function toggleSection(sectionId) {
    setSuccessMsg(null)
    setError(null)
    setPicked(prev => {
      const next = new Set(prev)
      next.has(sectionId) ? next.delete(sectionId) : next.add(sectionId)
      return next
    })
  }

  async function onSave() {
    setSaving(true)
    setError(null)
    setSuccessMsg(null)
    try {
      await saveStudentSchedule(periodId, [...picked])
      const fresh = await getSavedSchedule(profile.id, periodId)
      setSaved(fresh)
      setSuccessMsg('Horario guardado')
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const state = outlet.period?.current_state
  const isReference = state === 'horarios_en_elaboracion'
  if (state && !['horarios_en_elaboracion', 'horario_publicado', 'cerrado'].includes(state)) {
    return (
      <EmptyState
        icon="🗓️"
        title="El horario todavía no está listo"
        description="Cuando el administrador abra la elaboración de horarios, aquí verás el horario de referencia."
      />
    )
  }

  if (busy) return <Spinner label="Cargando secciones publicadas…" />

  if (sections.length === 0) {
    return (
      <EmptyState
        icon="🗓️"
        title="Aún no hay horarios publicados"
        description="Cuando el administrador publique el horario, aparecerá aquí."
      />
    )
  }

  const isClosed = state === 'cerrado'
  const isFinal = state === 'horario_publicado' || isClosed
  const canSave = picked.size > 0 && analysis.valid && !saving && !isClosed

  return (
    <>
    {isReference && (
      <div className="alert alert--info" style={{ marginBottom: 12 }}>
        <strong>Horario de referencia.</strong> Es el horario del ciclo anterior y los docentes lo están revisando,
        así que puede cambiar. Arma tu horario tentativo: si un curso que guardaste cambia, te avisamos.
        ¿Algo no te cuadra? Haz clic en el curso en la vista semanal para pedir un cambio; tus pedidos quedan en <Link to="/regular/solicitudes">Mis pedidos</Link>.
      </div>
    )}
    {isFinal && (
      <div className="alert alert--info" style={{ marginBottom: 12 }}>
        <strong>Horario final publicado.</strong>{' '}
        {isClosed
          ? 'El ciclo ya está cerrado: tu horario guardado queda como referencia para la matrícula.'
          : 'Ya no se reciben pedidos de cambio. Revisa tu horario: si algún curso cambió o se cruza, ajústalo y guárdalo. Después matricúlate en la página oficial de la UNI.'}
      </div>
    )}
    {accepted.length > 0 && (
      <div className="alert alert--success" style={{ marginBottom: 12 }}>
        <strong>{accepted.length === 1 ? 'Tienes 1 cambio aceptado' : `Tienes ${accepted.length} cambios aceptados`} que aún no se ve{accepted.length === 1 ? '' : 'n'} aquí:</strong>{' '}
        {accepted.map(r => `${prettyCourseName(r.sections?.courses?.name) || r.sections?.courses?.code} · ${r.sections?.code} → ${DAY_NAMES[r.proposed_day - 1]} ${String(r.proposed_start).slice(0, 5)}–${String(r.proposed_end).slice(0, 5)}`).join('; ')}.
        {' '}Se aplica{accepted.length === 1 ? '' : 'n'} cuando el docente envíe su horario final.
      </div>
    )}
    <div className="sched-page">
      {/* Columna izquierda: validación arriba y selector debajo, del alto de la vista semanal */}
      <div className="sched-page__side">
        <div className="sched-page__side-inner">
          {isFinal && (
            <div className="sched-page__enroll">
              <EnrollmentNotice period={outlet.period}
                note="Matricúlate en las secciones de tu horario guardado." />
            </div>
          )}
          <div className="sched-page__report">
            <ConflictReport analysis={analysis} saved={saved} />
          </div>
          <div className="sched-page__picker">
            {pickedSections.length > 0 && (
              <div className="picked-list">
                <div className="picked-list__title">Mis cursos elegidos ({pickedSections.length})</div>
                {pickedSections.map(sec => (
                  <span key={sec.section_id} className="picked-chip" style={{ borderLeftColor: sec.color }}
                    title={`${sec.course_name} (${sec.course_code} · ${sec.section_code})`}>
                    <span className="picked-chip__name">{prettyCourseName(sec.course_name)}</span>
                    <span className="picked-chip__code">{sec.course_code} · {sec.section_code}</span>
                    <button type="button" aria-label={`Quitar ${sec.course_code}`}
                      onClick={() => toggleSection(sec.section_id)}>×</button>
                  </span>
                ))}
              </div>
            )}
            <h3 className="sched-page__title">Secciones disponibles</h3>
            <select className="form-select" value={cycle} onChange={e => setCycle(e.target.value)}
              style={{ marginBottom: 6 }} aria-label="Filtrar por ciclo">
              <option value="">Todos los ciclos{disp ? ` (1.º a ${disp.to}.º)` : ''}</option>
              {cycles.map(c => (
                <option key={c} value={String(c)}>
                  {c ? `Ciclo ${c}` : 'Electivos'}
                </option>
              ))}
            </select>
            {disp && (
              <p className="u-muted" style={{ fontSize: 12, margin: '0 0 10px' }}>
                Por tus créditos estás en {disp.completed}.º ciclo; puedes ver cursos hasta {disp.to}.º.
              </p>
            )}
            <SectionPicker
              sections={visibleSections}
              pickedIds={picked}
              onToggle={toggleSection}
              disabled={isClosed}
            />
          </div>
        </div>
      </div>

      {/* Columna central: rejilla */}
      <div className="sched-page__grid-wrap">
        <h3 className="sched-page__title">Vista semanal</h3>
        <p className="u-muted" style={{ fontSize: 12, margin: '0 0 8px' }}>
          {isReference
            ? 'Elige tus cursos en «Secciones disponibles». Para pedir un cambio, haz clic en el bloque del curso.'
            : isClosed ? 'Este es tu horario guardado.' : 'Elige tus cursos en «Secciones disponibles» y guarda tu horario.'}
        </p>
        <WeekGrid
          sections={pickedSections}
          conflictKeys={conflictSectionIds}
          onBlockClick={(b, e) => setPop({
            block: b,
            anchor: { x: e?.clientX ?? window.innerWidth / 2, y: e?.clientY ?? 120 }
          })}
        />
        {pop && (
          <ChangePopover
            key={`${pop.block.key}-${pop.anchor.x}-${pop.anchor.y}`}
            block={pop.block}
            anchor={pop.anchor}
            canRequest={state === 'horarios_en_elaboracion'}
            onClose={() => setPop(null)}
            onRemove={id => toggleSection(id)}
          />
        )}
        <div className="sched-page__actions">
          <Button
            variant="primary"
            onClick={onSave}
            disabled={!canSave}
          >
            {saving ? 'Guardando…' : 'Guardar horario'}
          </Button>
          {error && (
            <span style={{ color: 'var(--c-danger)', fontSize: 13, alignSelf: 'center' }}>
              {error}
            </span>
          )}
          {successMsg && (
            <span style={{ color: 'var(--c-success)', fontSize: 13, alignSelf: 'center' }}>
              ✓ {successMsg}
            </span>
          )}
        </div>
      </div>

    </div>
    </>
  )
}
