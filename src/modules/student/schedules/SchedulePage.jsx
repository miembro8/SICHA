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
      : cycle === 'ventana'
        ? sectionsWithColor.filter(s => !disp || s.cycle == null || s.cycle >= disp.from)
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

  const canSave = picked.size > 0 && analysis.valid && !saving

  return (
    <>
    {isReference && (
      <div className="alert alert--info" style={{ marginBottom: 12 }}>
        <strong>Horario de referencia.</strong> Es el horario del ciclo anterior y los docentes lo están revisando,
        así que puede cambiar. Arma tu horario tentativo: si un curso que guardaste cambia, te avisamos.
        ¿Algo no te cuadra? <Link to="/regular/solicitudes">Pide un cambio de horario</Link>.
      </div>
    )}
    <div className="sched-page">
      {/* Columna izquierda: validación arriba y selector debajo, del alto de la vista semanal */}
      <div className="sched-page__side">
        <div className="sched-page__side-inner">
          <div className="sched-page__report">
            <ConflictReport analysis={analysis} saved={saved} />
          </div>
          <div className="sched-page__picker">
            <h3 className="sched-page__title">Secciones disponibles</h3>
            <select className="form-select" value={cycle} onChange={e => setCycle(e.target.value)}
              style={{ marginBottom: 6 }} aria-label="Filtrar por ciclo">
              <option value="">Todos mis ciclos{disp ? ` (1.º a ${disp.to}.º)` : ''}</option>
              <option value="ventana">
                {disp ? `Solo dispersión: ${disp.from}.º a ${disp.to}.º` : 'Solo dispersión'}
              </option>
              {cycles.map(c => (
                <option key={c} value={String(c)}>
                  {!c ? 'Electivos' : disp && c < disp.from ? `Ciclo ${c} (anterior, si debes un curso)` : `Ciclo ${c}`}
                </option>
              ))}
            </select>
            {disp && (
              <p className="u-muted" style={{ fontSize: 12, margin: '0 0 10px' }}>
                Por tus créditos, asumimos que aprobaste hasta {disp.completed ? `${disp.completed}.º ciclo` : 'ningún ciclo completo'}.
                Por dispersión puedes llevar {disp.from}.º, {disp.from + 1}.º y {disp.to}.º. Los ciclos anteriores siguen a la vista por si debes algún curso.
              </p>
            )}
            <SectionPicker
              sections={visibleSections}
              pickedIds={picked}
              onToggle={toggleSection}
              disabled={false}
            />
          </div>
        </div>
      </div>

      {/* Columna central: rejilla */}
      <div className="sched-page__grid-wrap">
        <h3 className="sched-page__title">Vista semanal</h3>
        <WeekGrid
          sections={pickedSections}
          conflictKeys={conflictSectionIds}
        />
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
