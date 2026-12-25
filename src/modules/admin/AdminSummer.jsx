import { useEffect, useState } from 'react'
import { getActiveSummerPeriod, getDemand, getSurveyTimeline, downloadSummerReport } from '../../services/summer.service'
import Donut from '../../components/charts/Donut'
import AreaChart from '../../components/charts/AreaChart'
import {
  upsertSummerCourse, openSummerCourse, discardSummerCourse,
  listTeachers, getTeacherHistory, getOpenSections, updatePeriod
} from '../../services/admin.service'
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

// Un docente con cuenta se identifica por su id; uno que solo figura en el horario, por su nombre
const keyOf = t => (t.teacher_id ? `id:${t.teacher_id}` : `name:${t.teacher_name}`)
const fromKey = k => (k.startsWith('id:') ? { teacher_id: k.slice(3) } : { teacher_name: k.slice(5) })
const uniqueKeys = list => [...new Set(list.map(keyOf))]

/* Docente de una sección. Primero los que dictaron el curso, según el horario del último ciclo regular. */
function TeacherSelect({ section, value, past, teachers, names, disabled, onChange }) {
  const pastKeys = uniqueKeys(past)
  const label = new Map([
    ...names.map(n => [`name:${n}`, n]),
    ...teachers.map(t => [`id:${t.id}`, t.full_name || t.email])
  ])
  const others = [...label.keys()].filter(k => !pastKeys.includes(k))
  const option = k => <option key={k} value={k}>{label.get(k) ?? past.find(t => keyOf(t) === k)?.teacher_name}</option>
  return (
    <label className="admin__section">
      <span>Sección {section}</span>
      <select className="form-select" value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
        <option value="">Elige docente…</option>
        {pastKeys.length > 0 && <optgroup label={`Dictó este curso en ${past[0].period_code}`}>{pastKeys.map(option)}</optgroup>}
        <optgroup label="Con cuenta">{others.filter(k => k.startsWith('id:')).map(option)}</optgroup>
        <optgroup label="Sin cuenta todavía">{others.filter(k => k.startsWith('name:')).map(option)}</optgroup>
      </select>
    </label>
  )
}

function Row({ r, periodId, teachers, names, past, open, onDone }) {
  const [min, setMin] = useState(r.min_interested)
  const [cap, setCap] = useState(r.section_capacity)
  const [count, setCount] = useState(null)      // null: lo ya abierto o lo sugerido por el tope
  const [picks, setPicks] = useState({})        // cambios del admin, por número de sección
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const isOpen = r.course_status === 'confirmado'
  const suggested = Math.max(1, Math.ceil(r.interested_count / (cap || 1)))
  const sections = Math.min(10, Math.max(1, count ?? (isOpen && open.length ? open.length : suggested)))
  const pastKeys = uniqueKeys(past)
  const chosen = Array.from({ length: sections }, (_, i) =>
    picks[i] ?? (isOpen && open[i] ? keyOf(open[i]) : pastKeys[i] ?? ''))
  const withoutAccount = chosen.filter(k => k.startsWith('name:')).map(k => k.slice(5))

  async function decide(toOpen) {
    setBusy(true); setError(null)
    try {
      if (toOpen) {
        await openSummerCourse({ periodId, courseId: r.course_id, teachers: chosen.map(fromKey), min, capacity: cap })
      } else {
        await discardSummerCourse(periodId, r.course_id)
      }
      await onDone()
      setCount(null); setPicks({})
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
        <Button size="sm" variant="ghost" disabled={busy}
          onClick={() => decide(false)}>Descartar</Button>
        <div className="admin__sections">
          <label className="admin__section">
            <span>Secciones</span>
            <input className="form-input" type="number" min="1" max="10" value={sections} disabled={busy}
              onChange={e => setCount(Number(e.target.value) || 1)} />
            {sections !== suggested && (
              <span className="admin__muted">Con {r.interested_count} {r.interested_count === 1 ? 'alumno' : 'alumnos'} y tope de {cap}: {suggested}</span>
            )}
          </label>
          {chosen.map((k, i) => (
            <TeacherSelect key={i} section={String.fromCharCode(65 + i)} value={k} past={past} teachers={teachers} names={names}
              disabled={busy} onChange={v => setPicks(p => ({ ...p, [i]: v }))} />
          ))}
          {withoutAccount.length > 0 && (
            <p className="admin__muted">
              Sin cuenta: {[...new Set(withoutAccount)].join(', ')}. Para que arme su horario, vincúlalo en «Usuarios y roles».
            </p>
          )}
          <Button size="sm" variant="primary" disabled={busy || chosen.includes('')}
            title={chosen.includes('') ? 'Primero elige el docente de cada sección' : undefined}
            onClick={() => decide(true)}>
            {isOpen ? 'Guardar secciones' : sections === 1 ? 'Abrir curso' : `Abrir ${sections} secciones`}
          </Button>
        </div>
        {error && <div className="alert alert--error">{error}</div>}
      </td>
    </tr>
  )
}

export default function AdminSummer() {
  const [period, setPeriod] = useState(null)
  const [rows, setRows] = useState([])
  const [teachers, setTeachers] = useState([])
  const [history, setHistory] = useState([])
  const [openSections, setOpenSections] = useState([])
  const [timeline, setTimeline] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load(p = period) {
    if (!p) return
    const [demand, secs] = await Promise.all([getDemand(p.id), getOpenSections(p.id)])
    // Un curso sin alumnos ni decisión (lo quitaron todos los que lo eligieron) no se lista
    setRows(demand.filter(r => r.interested > 0 || r.course_status !== 'en_sondeo')); setOpenSections(secs)
    try { setTimeline(await getSurveyTimeline(p.id)) } catch { /* sin permiso o sin datos */ }
  }

  useEffect(() => {
    let channel
    ;(async () => {
      try {
        const p = await getActiveSummerPeriod()
        setPeriod(p)
        listTeachers().then(setTeachers, () => setTeachers([]))
        getTeacherHistory().then(setHistory, e => setError(e.message))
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
  const names = [...new Set(history.filter(h => !h.teacher_id).map(h => h.teacher_name))].sort((a, b) => a.localeCompare(b))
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
          El mínimo y el tope por sección se pueden cambiar por curso. SICHA sugiere cuántas secciones abrir según el tope,
          y como docente a quien dictó el curso en el último ciclo regular; puedes cambiar ambos.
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
                {rows.map(r => <Row key={r.course_id} r={r} periodId={period.id} teachers={teachers} names={names}
                  past={history.filter(h => h.course_id === r.course_id)} open={openSections.filter(o => o.course_id === r.course_id)} onDone={() => load()} />)}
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
