import { useEffect, useState } from 'react'
import { getActiveSummerPeriod, getDemand, getSurveyTimeline, downloadSummerReport } from '../../services/summer.service'
import Donut from '../../components/charts/Donut'
import AreaChart from '../../components/charts/AreaChart'
import {
  upsertSummerCourse, openSummerCourse, discardSummerCourse, restoreSummerCourse, listSummerCatalog,
  listTeachers, listDocentes, getTeacherHistory, getOpenSections, updatePeriod
} from '../../services/admin.service'
import { supabase } from '../../services/supabase'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import './admin.css'
import CommitmentCharts from '../student/summer/shared/CommitmentCharts'
import { chartsCourse } from '../../shared/summerGroups'
import SummerPrices from './SummerPrices'
import ChangeAnswers from './ChangeAnswers'
import { isSummerFinal } from './summerStages'
import { prettyCourseName } from '../../shared/courseName'

const STATUS_LABEL = { en_sondeo: 'En sondeo', confirmado: 'Se abre', descartado: 'No se abre' }

// Un docente se identifica por su nombre en el registro; una cuenta que aún no figura en él, por su id
const keyOf = t => (t.teacher_name ? `name:${t.teacher_name}` : `id:${t.teacher_id}`)
const fromKey = k => (k.startsWith('id:') ? { teacher_id: k.slice(3) } : { teacher_name: k.slice(5) })

/* Docente propuesto para un grupo. Primero los que dictaron el curso, según el horario del último ciclo regular. */
function TeacherSelect({ title, value, past, docentes, teachers, disabled, onChange }) {
  const accountOf = id => teachers.find(t => t.id === id)
  const label = new Map([
    ...docentes.map(d => {
      const account = accountOf(d.teacher_id)
      // Si la cuenta tiene otro nombre (cuentas de prueba), se indica cuál es
      return [keyOf(d), account && account.full_name !== d.teacher_name ? `${d.teacher_name} (${account.full_name})` : d.teacher_name]
    }),
    ...teachers.filter(t => !docentes.some(d => d.teacher_id === t.id)).map(t => [`id:${t.id}`, t.full_name || t.email])
  ])
  const pastKeys = past.map(keyOf)
  const withAccount = new Set(docentes.filter(d => d.teacher_id).map(keyOf))
  const others = [...label.keys()].filter(k => !pastKeys.includes(k))
  const hasAccount = k => k.startsWith('id:') || withAccount.has(k)
  const option = k => <option key={k} value={k}>{label.get(k) ?? k.slice(5)}</option>
  return (
    <label className="admin__section">
      {title && <span>{title}</span>}
      <select className="form-select" aria-label={title ?? 'Docente'} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
        <option value="">Elige docente…</option>
        {pastKeys.length > 0 && <optgroup label={`Dictó este curso en ${past[0].period_code}`}>{pastKeys.map(option)}</optgroup>}
        <optgroup label="Con cuenta">{others.filter(hasAccount).map(option)}</optgroup>
        <optgroup label="Sin cuenta todavía">{others.filter(k => !hasAccount(k)).map(option)}</optgroup>
      </select>
    </label>
  )
}

// En verano se proponen 1 o 2 docentes por curso; la sección la designa la facultad
const MAX_GROUPS = 2

function Row({ r, periodId, locked, canRestore, teachers, docentes, past, open, onDone }) {
  const [min, setMin] = useState(r.min_interested)
  const [cap, setCap] = useState(r.section_capacity)
  const [count, setCount] = useState(null)      // null: lo ya abierto o lo sugerido por el tope
  const [picks, setPicks] = useState({})        // cambios del admin, por grupo
  const [saving, setBusy] = useState(false)
  const busy = saving || locked                 // publicado el horario guía, solo se mira
  const [error, setError] = useState(null)

  const isOpen = r.course_status === 'confirmado'
  const suggested = r.interested_count > (cap || 1) ? MAX_GROUPS : 1
  const groups = count ?? (isOpen && open.length ? open.length : suggested)
  // Se sugiere a quienes dictaron la teoría; si fue uno solo, a él en los dos grupos
  const theory = past.filter(t => t.section_code)
  const likely = (theory.length ? theory : past).map(keyOf)
  const chosen = Array.from({ length: groups }, (_, i) =>
    picks[i] ?? (isOpen && open[i] ? keyOf(open[i]) : likely[i] ?? likely[0] ?? ''))
  const withoutAccount = docentes.filter(d => !d.teacher_id && chosen.includes(keyOf(d))).map(d => d.teacher_name)

  const limitsChanged = min !== r.min_interested || cap !== r.section_capacity
  const teachersChanged = isOpen && (groups !== open.length || chosen.some((k, i) => k !== keyOf(open[i])))
  const missing = chosen.includes('')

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

  async function run(action) {
    setBusy(true); setError(null)
    try { await action(); await onDone() }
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
      <td data-label="Tope por grupo">
        <input className="form-input" type="number" min="1" style={{ width: 70, display: 'inline-block' }} value={cap}
          onChange={e => setCap(Number(e.target.value))} disabled={busy} />
      </td>
      <td data-label="Grupos">
        <select className="form-select admin__groups" aria-label="Grupos" value={groups} disabled={busy} onChange={e => setCount(Number(e.target.value))}>
          <option value={1}>1</option>
          <option value={2}>2</option>
        </select>
        {groups !== suggested && <div className="admin__muted">Sugerido: {suggested}</div>}
      </td>
      <td className="admin__teachers">
        {chosen.map((k, i) => (
          <TeacherSelect key={i} title={groups === 1 ? null : `Grupo ${i + 1}`} value={k} past={past} docentes={docentes} teachers={teachers}
            disabled={busy} onChange={v => setPicks(p => ({ ...p, [i]: v }))} />
        ))}
        {withoutAccount.length > 0 && (
          <p className="admin__muted">
            Sin cuenta: {withoutAccount.join(', ')}. Para que arme su horario, vincúlalo en «Usuarios y roles».
          </p>
        )}
      </td>
      <td className="admin__decision">
        <span className={`admin__state ${isOpen ? 'is-active' : ''}`}>{STATUS_LABEL[r.course_status] ?? 'En sondeo'}</span>
        {!locked && <div className="admin__actions">
          {/* Abierto: un solo botón guarda mínimo, tope y docentes. Al docente que ya estaba no se le avisa otra vez. */}
          {isOpen ? (
            <Button size="sm" variant="primary" disabled={busy || missing || !(limitsChanged || teachersChanged)}
              onClick={() => decide(true)}>Guardar cambios</Button>
          ) : (
            <>
              <Button size="sm" variant="primary" disabled={busy || missing}
                title={missing ? 'Primero elige el docente' : undefined} onClick={() => decide(true)}>Abrir curso</Button>
              {limitsChanged && (
                <Button size="sm" variant="ghost" disabled={busy}
                  onClick={() => run(() => upsertSummerCourse(periodId, r.course_id, { min_interested: min, section_capacity: cap }))}>Guardar sin abrir</Button>
              )}
            </>
          )}
          {r.course_status !== 'descartado' && (
            <button type="button" className="admin__discard" disabled={busy} onClick={() => decide(false)}>Descartar curso</button>
          )}
          {r.course_status === 'descartado' && canRestore && (
            <button type="button" className="admin__discard" disabled={busy}
              onClick={() => run(() => restoreSummerCourse(periodId, r.course_id))}>Volver a la lista</button>
          )}
        </div>}
        {error && <div className="alert alert--error">{error}</div>}
      </td>
    </tr>
  )
}

export default function AdminSummer() {
  const [period, setPeriod] = useState(null)
  const [rows, setRows] = useState([])
  const [teachers, setTeachers] = useState([])
  const [docentes, setDocentes] = useState([])
  const [history, setHistory] = useState([])
  const [openSections, setOpenSections] = useState([])
  const [catalog, setCatalog] = useState([])
  const [added, setAdded] = useState([])          // cursos sin votos que el admin trajo a la tabla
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
        listDocentes().then(setDocentes, e => setError(e.message))
        listSummerCatalog().then(setCatalog, e => setError(e.message))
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

  // Cursos sin votos ni decisión que el admin quiere abrir o descartar de antemano
  const tableRows = [...rows, ...added.filter(id => !rows.some(r => r.course_id === id)).map(id => {
    const c = catalog.find(x => x.course_id === id)
    return {
      course_id: id, code: c.course_code, name: c.course_name, course_status: 'en_sondeo', interested_count: 0, is_low: true,
      min_interested: period.default_min_interested, section_capacity: period.default_section_capacity
    }
  })]
  const addable = catalog.filter(c => !tableRows.some(r => r.course_id === c.course_id))
  const locked = isSummerFinal(period.current_state)
  const beforeFinal = !['cursos_confirmados', 'horario_publicado', 'cerrado'].includes(period.current_state)

  const opened    = rows.filter(r => r.course_status === 'confirmado').length
  const discarded = rows.filter(r => r.course_status === 'descartado').length
  const pending   = rows.filter(r => r.course_status !== 'confirmado' && r.course_status !== 'descartado')
  const reached   = pending.filter(r => !r.is_low).length
  const below     = pending.length - reached
  // Sondeo 2: los alumnos también votan por cursos que nadie abrió; si llegan al mínimo, el admin debe enterarse
  const inRound2 = ['confirmacion_final', 'sondeo_2_cerrado'].includes(period.current_state)
  const waitingToOpen = inRound2 ? pending.filter(r => !r.is_low) : []
  const totalStudents = timeline.length ? timeline[timeline.length - 1].value : null

  return (
    <div className="admin">
      {waitingToOpen.length > 0 && (
        <div className="alert alert--warning">
          <strong>{waitingToOpen.length === 1 ? 'Un curso sin abrir ya llegó al mínimo:' : 'Hay cursos sin abrir que ya llegaron al mínimo:'}</strong>
          {' '}{waitingToOpen.map(r => `${prettyCourseName(r.name) || r.code} (${r.interested_count} alumnos)`).join(', ')}.
          {' '}Ábrelo abajo y asigna docente, o descártalo. Si no lo abres antes de la decisión final, no se abre y sus alumnos tendrán que cambiar.
        </div>
      )}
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

      {!beforeFinal && <ChangeAnswers period={period} refreshKey={rows} />}

      <CommitmentCharts rows={rows.filter(r => chartsCourse(r, period.current_state))} />

      <Card title={`Demanda del sondeo · ${period.name}`}
        actions={rows.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => downloadSummerReport(period).catch(e => setError(e.message))}>
            Descargar reporte (Excel)
          </Button>
        )}>
        {locked ? (
          <p className="admin__muted">El horario guía ya se publicó y es definitivo: aquí solo puedes mirar cómo quedó.</p>
        ) : (<>
        <p className="admin__muted">
          Al abrir un curso propones 1 o 2 docentes. Si los alumnos pasan del tope, SICHA sugiere dos grupos: pueden ser
          del mismo docente o de dos distintos. La sección (A, B…) la designa la facultad y sale con el horario oficial.
        </p>
        <p className="admin__muted">
          Puedes abrir, cambiar docente o descartar en cualquier momento hasta la decisión final, también con el
          sondeo 2 abierto. Un curso descartado desaparece de la lista de los alumnos y se avisa a quienes lo habían elegido.
        </p>
        </>)}
        {beforeFinal && addable.length > 0 && (
          <div className="form-row">
            <label className="form-label" htmlFor="add-course">Abrir o descartar un curso que todavía no tiene votos</label>
            <select id="add-course" className="form-select" style={{ maxWidth: 420 }} value=""
              onChange={e => setAdded(a => [...a, e.target.value])}>
              <option value="">Elige un curso…</option>
              {addable.map(c => <option key={c.course_id} value={c.course_id}>{prettyCourseName(c.course_name) || c.course_code} ({c.course_code})</option>)}
            </select>
          </div>
        )}
        {error && <div className="alert alert--error">{error}</div>}
        {tableRows.length === 0 ? (
          <EmptyState icon="📊" title="Todavía nadie respondió el sondeo" />
        ) : (
          <div className="admin__table">
            <table className="tbl">
              <thead>
                <tr><th>Curso</th><th>Interesados</th><th>Mínimo</th><th>Tope por grupo</th><th>Grupos</th><th>Docentes propuestos</th><th>Decisión</th></tr>
              </thead>
              <tbody>
                {tableRows.map(r => <Row key={r.course_id} r={r} periodId={period.id} locked={locked} canRestore={beforeFinal} teachers={teachers} docentes={docentes}
                  past={history.filter(h => h.course_id === r.course_id)} open={openSections.filter(o => o.course_id === r.course_id)} onDone={() => load()} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SummerPrices
        rows={rows.filter(r => r.course_status === 'confirmado')}
        hourCost={period.hour_cost}
        locked={locked}
        onHourCost={async v => { await updatePeriod(period.id, { hour_cost: v }); setPeriod(p => ({ ...p, hour_cost: v })); await load() }}
        onHours={async (courseId, v) => { await upsertSummerCourse(period.id, courseId, { weekly_hours: v }); await load() }}
      />
    </div>
  )
}
