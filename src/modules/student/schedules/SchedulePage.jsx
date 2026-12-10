import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  getPublishedSections,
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

  // Cargar secciones + horario guardado
  useEffect(() => {
    if (!periodId) return
    let mounted = true
    ;(async () => {
      setBusy(true)
      try {
        const [secs, sv] = await Promise.all([
          getPublishedSections(periodId),
          getSavedSchedule(profile.id, periodId)
        ])
        if (!mounted) return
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
  if (state && !['horario_publicado', 'cerrado'].includes(state)) {
    return (
      <EmptyState
        icon="🗓️"
        title="El horario todavía no se publica"
        description="Los docentes están armando el horario. Mientras tanto puedes pedir cambios en «Pedir cambio de horario»."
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
    <div className="sched-page">
      {/* Columna izquierda: selector */}
      <div className="sched-page__picker">
        <h3 className="sched-page__title">Secciones disponibles</h3>
        <SectionPicker
          sections={sectionsWithColor}
          pickedIds={picked}
          onToggle={toggleSection}
          disabled={false}
        />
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

      {/* Columna derecha: validación */}
      <div className="sched-page__report">
        <ConflictReport analysis={analysis} saved={saved} />
      </div>
    </div>
  )
}
