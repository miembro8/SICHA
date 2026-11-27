import { useEffect, useMemo, useState } from 'react'
import {
  getConfirmedCourses,
  getSurvey,
  getPreenrollment,
  submitPreenrollment,
  getMaxCredits,
  getMyPriority,
  getAvailableCourses
} from '../../../../services/summer.service'
import { supabase } from '../../../../services/supabase'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import EmptyState from '../../../../components/EmptyState'
import CoursePickerSidebar from './CoursePickerSidebar'
import DemandPanel from '../shared/DemandPanel'
import './preenrollment.css'

const MAX = 2
const OFFICIAL_URL = 'https://matricula-alumno.uni.edu.pe/login'

export default function Preenrollment({ period, profile }) {
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState(null)
  const [saved, setSaved]       = useState(false)
  const [saving, setSaving]     = useState(false)

  const [confirmed, setConfirmed]         = useState([])   // cursos confirmados
  const [surveyCourses, setSurveyCourses] = useState([])   // ids del sondeo
  const [picked, setPicked]               = useState([])   // section_ids seleccionados
  const [existing, setExisting]           = useState(null) // prematrícula previa

  const [maxCredits, setMaxCredits] = useState(null)
  const [priority, setPriority]     = useState(null)

  const [availableCourses, setAvailableCourses] = useState([])

  const isOpen = period.current_state === 'prematricula_abierta'

  /* -----------------------------------------------------------
   * Carga inicial
   * ----------------------------------------------------------- */
  useEffect(() => {
    let mounted = true

    ;(async () => {
      try {
        if (!profile?.school_id) {
          throw new Error('Tu perfil no tiene una escuela asignada.')
        }

        // Obtener código de escuela para filtrar la carga horaria
        const { data: school } = await supabase
          .from('schools')
          .select('code')
          .eq('id', profile.school_id)
          .single()

        const [conf, survey, pre, mc, pr, available] = await Promise.all([
          getConfirmedCourses(period.id),
          getSurvey(profile.id, period.id),
          getPreenrollment(profile.id, period.id),
          profile.code ? getMaxCredits(profile.code) : Promise.resolve(null),
          getMyPriority(profile.id, period.id),
          getAvailableCourses(period.id, school?.code ?? null)
        ])

        if (!mounted) return

        setConfirmed(conf)
        setSurveyCourses(survey?.survey_courses?.map(sc => sc.course_id) ?? [])
        setExisting(pre)
        setMaxCredits(mc)
        setPriority(pr)
        setAvailableCourses(available)

        // Restaurar selección previa (si existe prematrícula guardada)
        if (pre?.preenrollment_courses) {
          // La prematrícula guarda course_ids, pero la vista devuelve section_ids.
          // Necesitamos mapear course_id → section_id de la oferta disponible.
          const savedCourseIds = pre.preenrollment_courses.map(pc => pc.course_id)
          const matchingSections = available
            .filter(a => savedCourseIds.includes(a.course_id))
            .map(a => a.section_id)
          setPicked(matchingSections)
        } else if (survey?.survey_courses) {
          // Sin prematrícula previa: pre-seleccionar secciones de los cursos del sondeo
          const surveyCourseIds = survey.survey_courses.map(sc => sc.course_id)
          const matchingSections = available
            .filter(a => surveyCourseIds.includes(a.course_id))
            .map(a => a.section_id)
          setPicked(matchingSections)
        }
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setLoading(false)
      }
    })()

    return () => { mounted = false }
  }, [period.id, profile?.id, profile?.school_id, profile?.code])

  /* -----------------------------------------------------------
   * Elegibilidad
   * Cursos elegibles = confirmados ∩ sondeo
   * ----------------------------------------------------------- */
  const eligibleCourseIds = useMemo(
    () => new Set(
      confirmed
        .filter(c => surveyCourses.includes(c.course_id))
        .map(c => c.course_id)
    ),
    [confirmed, surveyCourses]
  )

  // Filtramos la carga horaria a solo los cursos elegibles
  const eligibleAvailable = useMemo(
    () => availableCourses.filter(a => eligibleCourseIds.has(a.course_id)),
    [availableCourses, eligibleCourseIds]
  )

  const totalCredits = useMemo(() => {
    const pickedCourseIds = new Set(
      eligibleAvailable
        .filter(a => picked.includes(a.section_id))
        .map(a => a.course_id)
    )
    return eligibleAvailable
      .filter(a => pickedCourseIds.has(a.course_id))
      .reduce((sum, a) => sum + (a.credits ?? 0), 0)
  }, [eligibleAvailable, picked])

  const exceededCredits = maxCredits != null && totalCredits > maxCredits

  /* -----------------------------------------------------------
   * Selección
   * ----------------------------------------------------------- */
  function toggleSection(sectionId) {
    if (!isOpen) return
    setError(null)

    if (picked.includes(sectionId)) {
      setPicked(p => p.filter(x => x !== sectionId))
      return
    }

    // Verificar que no se pase del máximo de cursos
    const sectionData = eligibleAvailable.find(a => a.section_id === sectionId)
    if (!sectionData) return

    const pickedCourseIds = new Set(
      eligibleAvailable
        .filter(a => picked.includes(a.section_id))
        .map(a => a.course_id)
    )

    if (!pickedCourseIds.has(sectionData.course_id) && pickedCourseIds.size >= MAX) {
      setError('En ciclo verano solo puedes seleccionar un máximo de 2 cursos.')
      return
    }

    setPicked(p => [...p, sectionId])
  }

  /* -----------------------------------------------------------
   * Guardar
   * ----------------------------------------------------------- */
  async function onSave() {
    setError(null)
    setSaved(false)
    setSaving(true)

    try {
      if (picked.length === 0) {
        throw new Error('Selecciona al menos una sección.')
      }
      if (exceededCredits) {
        throw new Error(
          `Has superado el máximo de ${maxCredits} créditos para tu rango de promedio.`
        )
      }

      // Convertir section_ids a course_ids únicos (el RPC espera course_ids)
      const pickedCourseIds = [...new Set(
        eligibleAvailable
          .filter(a => picked.includes(a.section_id))
          .map(a => a.course_id)
      )]

      await submitPreenrollment(pickedCourseIds)

      setSaved(true)
      const fresh = await getPreenrollment(profile.id, period.id)
      setExisting(fresh)
    } catch (e) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  /* -----------------------------------------------------------
   * Render
   * ----------------------------------------------------------- */
  if (loading) return <Spinner label="Cargando prematrícula…" />

  // No hay cursos elegibles (nada confirmado o nada en el sondeo)
  if (eligibleAvailable.length === 0) {
    return (
      <div className="summer__grid">
        <div>
          <Card title="Prematrícula del ciclo verano">
            <EmptyState
              icon="📭"
              title="Aún no hay horarios publicados"
              description="Cuando los docentes confirmen los horarios y el decano los apruebe, podrás prematricularte."
            />
          </Card>
        </div>
        <aside>
          <DemandPanel periodId={period.id} />
        </aside>
      </div>
    )
  }

  const pickedCourseCount = new Set(
    eligibleAvailable
      .filter(a => picked.includes(a.section_id))
      .map(a => a.course_id)
  ).size

  return (
    <div className="summer__grid">
      <div>
        <Card title="Prematrícula del ciclo verano">
          {!isOpen && (
            <div className="alert alert--warning">
              La prematrícula no está abierta en este momento.
            </div>
          )}

          <p className="summer__hint">
            Solo puedes elegir entre los cursos que confirmaste en el sondeo.
            Máximo 2 cursos en ciclo verano.
          </p>

          {/* Resumen de contexto */}
          {maxCredits != null && (
            <div className="alert alert--info">
              <strong>Créditos máximos permitidos:</strong> {maxCredits}
              {' · '}
              <strong>Seleccionados:</strong> {totalCredits}
              {priority && (
                <div style={{ marginTop: 4 }}>
                  <strong>Prioridad de matrícula:</strong> Nivel {priority.priority_level}
                  <div style={{ fontSize: 12, marginTop: 2 }}>{priority.reason}</div>
                </div>
              )}
            </div>
          )}

          {exceededCredits && (
            <div className="alert alert--error">
              Has superado el límite de {maxCredits} créditos. Deselecciona algún curso.
            </div>
          )}

          {/* Contador */}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <span className={`counter ${pickedCourseCount === MAX ? 'is-full' : ''}`}>
              Cursos seleccionados: {pickedCourseCount}/{MAX}
            </span>
            {existing?.status === 'submitted' && (
              <span className="u-muted" style={{ fontSize: 12 }}>
                Última vez guardado: {new Date(existing.submitted_at).toLocaleString()}
              </span>
            )}
          </div>

          {error && <div className="alert alert--error">{error}</div>}
          {saved && <div className="alert alert--success">Prematrícula guardada.</div>}

          {/* Sidebar con filtros + lista de cursos/secciones */}
          <CoursePickerSidebar
            courses={eligibleAvailable}
            pickedIds={new Set(picked)}
            onToggle={toggleSection}
          />

          {eligibleAvailable.length > 0 && (
            <Button
              variant="primary"
              onClick={onSave}
              disabled={!isOpen || saving || exceededCredits}
              style={{ width: '100%', marginTop: 12 }}
            >
              {saving ? 'Guardando…' : 'Guardar prematrícula'}
            </Button>
          )}
        </Card>
      </div>

      <aside>
        <Card title="Estado de tu prematrícula">
          {existing?.status === 'submitted' && period.current_state !== 'matricula_oficial' && (
            <div className="alert alert--info">
              Prematrícula registrada. Espera la habilitación de la matrícula oficial.
            </div>
          )}

          {period.current_state === 'matricula_oficial' && (
            <>
              <div className="alert alert--success">
                El proceso está completo. Continúa en el portal oficial.
              </div>
              <a href={OFFICIAL_URL} target="_blank" rel="noreferrer">
                <Button variant="accent" style={{ width: '100%' }}>
                  Ir a matrícula oficial →
                </Button>
              </a>
            </>
          )}

          {!existing?.status && (
            <div className="u-muted" style={{ fontSize: 13 }}>
              Aún no has guardado una prematrícula.
            </div>
          )}
        </Card>

        <div style={{ marginTop: 16 }}>
          <DemandPanel periodId={period.id} />
        </div>
      </aside>
    </div>
  )
}
