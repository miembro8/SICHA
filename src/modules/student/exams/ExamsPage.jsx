import { Fragment, useEffect, useState } from 'react'
import {
  getExamPeriods, getExamTypes, getExamCourses, searchExams
} from '../../../services/exams.service'
import Card from '../../../components/Card'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import ExamFilters from './ExamFilters'
import ExamViewer from './ExamViewer'
import './exams.css'

export default function ExamsPage() {
  const [periods, setPeriods] = useState([])
  const [types, setTypes]     = useState([])
  const [courses, setCourses] = useState([])

  const [filter, setFilter] = useState({ period: '', type: '', course: '' })
  const [rows, setRows]     = useState([])
  const [openId, setOpenId] = useState(null)

  const [busy, setBusy]       = useState(true)
  const [searching, setSearching] = useState(false)
  const [error, setError]     = useState(null)

  // Carga inicial de catálogos
  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const [p, t, c] = await Promise.all([
          getExamPeriods(),
          getExamTypes(),
          getExamCourses()
        ])
        if (!mounted) return
        setPeriods(p); setTypes(t); setCourses(c)
        setRows(await searchExams({}))
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setBusy(false)
      }
    })()
    return () => { mounted = false }
  }, [])

  // Re-búsqueda al cambiar filtros
  useEffect(() => {
    if (busy) return
    let mounted = true
    setSearching(true)
    ;(async () => {
      try {
        const data = await searchExams({
          periodCode: filter.period || undefined,
          examType:   filter.type   || undefined,
          courseId:   filter.course || undefined
        })
        if (mounted) { setRows(data); setOpenId(null) }
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setSearching(false)
      }
    })()
    return () => { mounted = false }
  }, [filter, busy])

  function onChange(key, value) {
    setFilter(f => ({ ...f, [key]: value }))
  }
  function onClear() {
    setFilter({ period: '', type: '', course: '' })
  }

  const hasFilters = !!(filter.period || filter.type || filter.course)

  if (busy)  return <Spinner label="Cargando banco de exámenes…" />
  if (error) return <div className="alert alert--error">{error}</div>

  return (
    <div className="exams">
      <Card title="Buscar exámenes">
        <ExamFilters
          periods={periods}
          types={types}
          courses={courses}
          period={filter.period}
          type={filter.type}
          course={filter.course}
          onChange={onChange}
          onClear={onClear}
          disabled={searching}
        />
      </Card>

      <Card title={hasFilters ? `Resultados (${rows.length})` : 'Todos los exámenes'}>
        {searching ? (
          <Spinner label="Buscando…" />
        ) : rows.length === 0 ? (
          <EmptyState
            icon="📄"
            title="No hay exámenes con estos filtros"
            description={hasFilters
              ? 'Prueba con otros criterios o limpia los filtros.'
              : 'Cuando se suban exámenes al banco, aparecerán aquí.'}
          />
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th style={{ width: 100 }}>Ciclo</th>
                <th>Curso</th>
                <th style={{ width: 180 }}>Evaluación</th>
                <th style={{ width: 120, textAlign: 'right' }}>Ver</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <Fragment key={r.id}>
                  <tr>
                    <td><strong>{r.period_code}</strong></td>
                    <td>
                      {r.course_code} — {r.course_name}
                      <div style={{ fontSize: 11, color: 'var(--c-text-muted)' }}>
                        Ciclo {r.cycle}
                        {r.department_name && ` · ${r.department_name}`}
                      </div>
                    </td>
                    <td>{r.exam_type_label}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="exams__row-toggle"
                        onClick={() => setOpenId(openId === r.id ? null : r.id)}
                      >
                        {openId === r.id ? 'Cerrar' : 'Ver'}
                      </button>
                    </td>
                  </tr>
                  {openId === r.id && (
                    <tr>
                      <td colSpan={4} style={{ padding: 0, borderBottom: 'none' }}>
                        <ExamViewer exam={r} onClose={() => setOpenId(null)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  )
}
