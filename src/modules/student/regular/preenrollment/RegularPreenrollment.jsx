import { useEffect, useMemo, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import {
  getPublishedSections
} from '../../../../services/schedules.service'
import {
  getMyDebtStatus
} from '../../../../services/regular.service'
import {
  getPreenrollment,
  submitPreenrollment
} from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import '../regular.css'

const OFFICIAL_URL = 'https://matricula-alumno.uni.edu.pe/login'

export default function RegularPreenrollment() {
  const { period, profile } = useOutletContext()
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [saved, setSaved]     = useState(false)

  const [debt, setDebt] = useState(null)
  const [courses, setCourses] = useState([])   // cursos disponibles (con secciones publicadas)
  const [picked, setPicked] = useState([])     // course_ids
  const [existing, setExisting] = useState(null)

  const isOpen = period.current_state === 'prematricula_abierta'
  const isOfficial = period.current_state === 'matricula_oficial'

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const [d, sections, pre] = await Promise.all([
          getMyDebtStatus(),
          getPublishedSections(period.id),
          getPreenrollment(profile.id, period.id)
        ])
        if (!mounted) return

        setDebt(d)

        // Agrupar v_published_sections por curso
        const byCourse = new Map()
        sections.forEach(s => {
          if (!byCourse.has(s.course_id)) {
            byCourse.set(s.course_id, {
              course_id: s.course_id,
              course_code: s.course_code,
              course_name: s.course_name,
              cycle: s.cycle,
              credits: s.credits,
              department_name: s.department_name,
              sections_count: 0
            })
          }
          byCourse.get(s.course_id).sections_count += 1
        })
        setCourses([...byCourse.values()])

        setExisting(pre)
        if (pre?.preenrollment_courses) {
          setPicked(pre.preenrollment_courses.map(pc => pc.course_id))
        }
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setLoading(false)
      }
    })()
    return () => { mounted = false }
  }, [period.id, profile.id])

  function toggle(courseId) {
    if (!isOpen || debt?.is_debtor) return
    if (picked.includes(courseId)) {
      setPicked(p => p.filter(x => x !== courseId))
    } else {
      setPicked(p => [...p, courseId])
    }
    setError(null)
    setSaved(false)
  }

  async function onSave() {
    setError(null); setSaved(false)
    try {
      if (picked.length === 0) throw new Error('Selecciona al menos un curso')
      await submitPreenrollment(picked)
      setSaved(true)
      const fresh = await getPreenrollment(profile.id, period.id)
      setExisting(fresh)
    } catch (e) { setError(e.message) }
  }

  if (loading) return <Spinner label="Cargando prematrícula…" />

  // Bloqueador de deuda: no permitimos continuar
  if (debt?.is_debtor) {
    return (
      <Card title="Prematrícula ciclo regular">
        <div className="debt-block">
          <h3 className="debt-block__title">
            <span>⚠️</span> No puedes prematricularte
          </h3>
          <div className="debt-block__body">
            Registras deuda pendiente con la universidad.
            Regulariza tu situación antes de continuar.
          </div>
          <div className="debt-block__amount">
            S/ {Number(debt.total_amount).toFixed(2)}
          </div>
          <div className="debt-block__items">
            {debt.items.map((it, i) => (
              <div key={i} className="debt-block__item">
                <span>{it.concept}</span>
                <span style={{ fontWeight: 600 }}>
                  S/ {Number(it.amount).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card title="Prematrícula ciclo regular">
      {!isOpen && !isOfficial && (
        <div className="alert alert--warning">
          La prematrícula no está abierta en este momento.
        </div>
      )}

      <p className="regular__hint">
        Selecciona los cursos que deseas llevar este ciclo.
        No hay límite de cursos en el ciclo regular.
      </p>

      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <span className="counter">
          Cursos seleccionados: {picked.length}
        </span>
        {existing?.status === 'submitted' && (
          <span className="u-muted" style={{ fontSize: 12 }}>
            Última vez guardado: {new Date(existing.submitted_at).toLocaleString()}
          </span>
        )}
      </div>

      {error && <div className="alert alert--error">{error}</div>}
      {saved && <div className="alert alert--success">Prematrícula guardada.</div>}

      {courses.length === 0 && (
        <div className="alert alert--info">
          Aún no hay cursos con horarios publicados en este periodo.
        </div>
      )}

      {courses.map(c => {
        const checked = picked.includes(c.course_id)
        return (
          <label
            key={c.course_id}
            className="course-pick"
            style={{
              display: 'flex', alignItems: 'center', gap: 12,
              cursor: isOpen ? 'pointer' : 'not-allowed',
              opacity: !isOpen ? .6 : 1
            }}
          >
            <input
              type="checkbox"
              checked={checked}
              disabled={!isOpen}
              onChange={() => toggle(c.course_id)}
            />
            <div style={{ flex: 1 }}>
              <div className="course-pick__title">
                {c.course_code} — {c.course_name}
              </div>
              <div className="course-pick__code">
                Ciclo {c.cycle} · {c.credits} créditos · {c.sections_count} sección(es)
                {c.department_name && ` · ${c.department_name}`}
              </div>
            </div>
          </label>
        )
      })}

      {courses.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <Button
            variant="primary"
            onClick={onSave}
            disabled={!isOpen || picked.length === 0}
            style={{ width: '100%' }}
          >
            Guardar prematrícula
          </Button>
        </div>
      )}

      {isOfficial && (
        <div style={{ marginTop: 20, paddingTop: 20, borderTop: '1px solid var(--c-border)' }}>
          <div className="alert alert--success">
            El proceso está completo. Continúa en el portal oficial.
          </div>
          <a href={OFFICIAL_URL} target="_blank" rel="noreferrer">
            <Button variant="accent" style={{ width: '100%' }}>
              Ir a matrícula oficial →
            </Button>
          </a>
        </div>
      )}
    </Card>
  )
}
