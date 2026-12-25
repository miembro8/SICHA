import { useEffect, useState } from 'react'
import { getActiveSummerPeriod, getDemand, getSurveyTimeline, downloadSummerReport } from '../../services/summer.service'
import Donut from '../../components/charts/Donut'
import AreaChart from '../../components/charts/AreaChart'
import { upsertSummerCourse, decideSummerCourse, listTeachers, updatePeriod } from '../../services/admin.service'
import { supabase } from '../../services/supabase'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import './admin.css'
import CommitmentCharts from '../student/summer/shared/CommitmentCharts'
import SummerPrices from './SummerPrices'
import { prettyCourseName } from '../../shared/courseName'

const STATUS_LABEL = { en_sondeo: 'En sondeo', confirmado: 'Se abre', descartado: 'No se abre' }

function Row({ r, periodId, teachers, onDone }) {
  const [min, setMin] = useState(r.min_interested)
  const [cap, setCap] = useState(r.section_capacity)
  const [sections, setSections] = useState(r.projected_sections || 1)
  const [teacherId, setTeacherId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function decide(open) {
    setBusy(true); setError(null)
    try {
      await decideSummerCourse({ periodId, courseId: r.course_id, open, sections,
        teacherId: teacherId || null, min, capacity: cap })
      await onDone()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  async function save(fields) {
    setBusy(true); setError(null)
    try { await upsertSummerCourse(periodId, r.course_id, fields); await onDone() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <tr>
      <td><strong>{prettyCourseName(r.name) || r.code}</strong><div className="admin__muted">{r.code}</div></td>
      <td data-label="Interesados" style={{ textAlign: 'right', fontSize: 18, fontWeight: 700, color: r.is_low ? undefined : 'var(--c-success)' }}>{r.interested_count}</td>
      <td data-label="Mínimo">
        <input className="form-input" type="number" min="1" style={{ width: 70, display: 'inline-block' }} value={min}
          onChange={e => setMin(Number(e.target.value))} disabled={busy} />
      </td>
      <td data-label="Tope/sección">
        <input className="form-input" type="number" min="1" style={{ width: 70, display: 'inline-block' }} value={cap}
          onChange={e => setCap(Number(e.target.value))} disabled={busy} />
      </td>
      <td data-label="Situación">{STATUS_LABEL[r.course_status] ?? 'En sondeo'}</td>
      <td className="admin__decision">
        <Button size="sm" variant="ghost" disabled={busy}
          onClick={() => save({ min_interested: min, section_capacity: cap })}>Guardar</Button>{' '}
        <input className="form-input" type="number" min="1" title="Secciones a abrir" style={{ width: 56 }}
          value={sections} onChange={e => setSections(Number(e.target.value))} disabled={busy} />{' '}
        <select className="form-select" style={{ width: 170, display: 'inline-block' }} value={teacherId}
          onChange={e => setTeacherId(e.target.value)} disabled={busy} title="Docente que dictará el curso">
          <option value="">Docente…</option>
          {teachers.map(t => <option key={t.id} value={t.id}>{t.full_name || t.email}</option>)}
        </select>{' '}
        <Button size="sm" variant="primary" disabled={busy || !teacherId}
          title={teacherId ? 'Abrir el curso con este docente' : 'Primero elige el docente'}
          onClick={() => decide(true)}>Abrir</Button>{' '}
        <Button size="sm" variant="ghost" disabled={busy}
          onClick={() => decide(false)}>Descartar</Button>
        {error && <div className="alert alert--error">{error}</div>}
      </td>
    </tr>
  )
}

export default function AdminSummer() {
  const [period, setPeriod] = useState(null)
  const [rows, setRows] = useState([])
  const [teachers, setTeachers] = useState([])
  const [timeline, setTimeline] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load(p = period) {
    if (!p) return
    setRows(await getDemand(p.id))
    try { setTimeline(await getSurveyTimeline(p.id)) } catch { /* sin permiso o sin datos */ }
  }

  useEffect(() => {
    let channel
    ;(async () => {
      try {
        const p = await getActiveSummerPeriod()
        setPeriod(p)
        listTeachers().then(setTeachers, () => setTeachers([]))
        if (p) {
          await load(p)
          channel = supabase.channel(`admin-demand-${p.id}`)
            .on('postgres_changes',
              { event: '*', schema: 'public', table: 'summer_demand_counts', filter: `period_id=eq.${p.id}` },
              () => load(p))
            .subscribe()
        }
      } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
    return () => { if (channel) supabase.removeChannel(channel) }
  }, [])

  if (busy) return <Spinner label="Cargando demanda…" />
  if (!period) return <EmptyState icon="☀️" title="No hay un periodo de verano activo" description="Créalo y actívalo en «Periodos y publicación»." />

  const opened    = rows.filter(r => r.course_status === 'confirmado').length
  const discarded = rows.filter(r => r.course_status === 'descartado').length
  const pending   = rows.filter(r => r.course_status !== 'confirmado' && r.course_status !== 'descartado')
  const reached   = pending.filter(r => !r.is_low).length
  const below     = pending.length - reached
  const totalStudents = timeline.length ? timeline[timeline.length - 1].value : null

  return (
    <div className="admin">
      {rows.length > 0 && (
        <div className="admin__charts">
          <Card title="Estado de los cursos">
            <Donut
              centerLabel="cursos"
              data={[
                { label: 'Se abren',                  value: opened,    color: '#229ED9' },
                { label: 'Alcanzan el mínimo',        value: reached,   color: '#9B72CB' },
                { label: 'Bajo el mínimo',            value: below,     color: '#F2B84B' },
                { label: 'Descartados',               value: discarded, color: '#A3A3A3' }
              ]}
            />
          </Card>
          <Card title={`Alumnos que respondieron${totalStudents != null ? ` · ${totalStudents}` : ''}`}>
            {timeline.length
              ? <AreaChart points={timeline} valueLabel="Respuestas acumuladas" />
              : <p className="admin__muted">La curva aparece cuando lleguen las primeras respuestas.</p>}
            <p className="admin__muted" style={{ marginTop: 8 }}>Respuestas acumuladas por día del sondeo.</p>
          </Card>
        </div>
      )}

      {/* Sondeo 1: todos los cursos con votos. Desde el sondeo 2: solo los que se abren. */}
      <CommitmentCharts rows={rows.filter(r => (
        ['confirmacion_final', 'cursos_confirmados'].includes(period.current_state)
          ? r.course_status === 'confirmado' : r.interested > 0))} />

      <Card title={`Demanda del sondeo · ${period.name}`}
        actions={rows.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => downloadSummerReport(period).catch(e => setError(e.message))}>
            Descargar reporte (Excel)
          </Button>
        )}>
        <p className="admin__muted">
          El mínimo y el tope por sección se pueden cambiar por curso. Cuando decidas, marca qué cursos
          se abren y asigna su docente.
        </p>
        {error && <div className="alert alert--error">{error}</div>}
        {rows.length === 0 ? (
          <EmptyState icon="📊" title="Todavía nadie respondió el sondeo" />
        ) : (
          <div className="admin__table">
            <table className="tbl">
              <thead>
                <tr><th>Curso</th><th>Interesados</th><th>Mínimo</th><th>Tope/sección</th><th>Situación</th><th>Decisión</th></tr>
              </thead>
              <tbody>
                {rows.map(r => <Row key={r.course_id} r={r} periodId={period.id} teachers={teachers} onDone={() => load()} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SummerPrices
        rows={rows.filter(r => r.course_status === 'confirmado')}
        hourCost={period.hour_cost}
        onHourCost={async v => { await updatePeriod(period.id, { hour_cost: v }); setPeriod(p => ({ ...p, hour_cost: v })); await load() }}
        onHours={async (courseId, v) => { await upsertSummerCourse(period.id, courseId, { weekly_hours: v }); await load() }}
      />
    </div>
  )
}
