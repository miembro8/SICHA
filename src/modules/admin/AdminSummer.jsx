import CourseName from '../../components/CourseName'
import { useEffect, useState } from 'react'
import { getActiveSummerPeriod, getDemand, getSurveyTimeline, downloadSummerReport } from '../../services/summer.service'
import Donut from '../../components/charts/Donut'
import AreaChart from '../../components/charts/AreaChart'
import {
  upsertSummerCourse, openSummerCourse, discardSummerCourse, restoreSummerCourse, listSummerCatalog,
  setSummerLetter, getUnsignedStudents, listDocentes, getTeacherHistory, getOpenSections, updatePeriod
} from '../../services/admin.service'
import { watchDemand } from '../student/summer/shared/liveDemand'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import './admin.css'
import CommitmentCharts from '../student/summer/shared/CommitmentCharts'
import { chartsCourse, inSurvey1 } from '../../shared/summerGroups'
import LetterTag from '../../components/LetterTag'
import LetterDialog from './LetterDialog'
import UnsignedStudents from './UnsignedStudents'
import SummerPrices from './SummerPrices'
import ChangeAnswers from './ChangeAnswers'
import PaymentList from './PaymentList'
import { areTeachersFixed, canEditLetter, isSummerFinal, isSummerFixed } from './summerStages'
import { prettyCourseName } from '../../shared/courseName'

const STATUS_LABEL = { en_sondeo: 'En sondeo', confirmado: 'Se abre', descartado: 'No se abre' }

/* Docente propuesto para un grupo. Primero los que dictaron el curso, según el horario del último ciclo regular. */
function TeacherSelect({ title, value, past, docentes, disabled, onChange }) {
  const pastNames = past.map(t => t.teacher_name)
  const option = name => <option key={name} value={name}>{name}</option>
  return (
    <label className="admin__section">
      {title && <span>{title}</span>}
      <select className="form-select" aria-label={title ?? 'Docente'} value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
        <option value="">Elige docente…</option>
        {pastNames.length > 0 && <optgroup label={`Dictó este curso en ${past[0].period_code}`}>{pastNames.map(option)}</optgroup>}
        <optgroup label="Otros docentes">{docentes.filter(d => !pastNames.includes(d)).map(option)}</optgroup>
      </select>
    </label>
  )
}

// En verano se proponen 1 o 2 docentes por curso; la sección la designa la facultad
const MAX_GROUPS = 2

function Row({ r, cycle, periodId, locked, teachersFixed, letterOpen, unsigned, canRestore, docentes, past, open, onDone }) {
  const [min, setMin] = useState(r.min_interested)
  const [cap, setCap] = useState(r.section_capacity)
  const [count, setCount] = useState(null)      // null: lo ya abierto o lo sugerido por el tope
  const [picks, setPicks] = useState({})        // cambios del admin, por grupo
  const [saving, setBusy] = useState(false)
  const busy = saving || locked                 // publicado el horario guía, solo se mira
  const [error, setError] = useState(null)
  const [askLetter, setAskLetter] = useState(false)

  const isOpen = r.course_status === 'confirmado'
  const keepTeachers = isOpen && teachersFixed  // cerrado el sondeo 2, un curso abierto conserva sus docentes
  const suggested = r.interested_count > (cap || 1) ? MAX_GROUPS : 1
  const groups = count ?? (isOpen && open.length ? open.length : suggested)
  // Se sugiere a quienes dictaron la teoría; si fue uno solo, a él en los dos grupos
  const theory = past.filter(t => t.section_code)
  const likely = (theory.length ? theory : past).map(t => t.teacher_name)
  const chosen = Array.from({ length: groups }, (_, i) =>
    picks[i] ?? (isOpen && open[i] ? open[i].teacher_name : likely[i] ?? likely[0] ?? ''))

  const limitsChanged = min !== r.min_interested || cap !== r.section_capacity
  const teachersChanged = isOpen && (groups !== open.length || chosen.some((k, i) => k !== open[i].teacher_name))
  const missing = chosen.includes('')

  const openCourse = () => openSummerCourse({ periodId, courseId: r.course_id, teacherNames: chosen, min, capacity: cap })
  async function afterOpen() { await onDone(); setCount(null); setPicks({}) }

  async function decide(toOpen) {
    setBusy(true); setError(null)
    try {
      if (toOpen) {
        await openCourse()
      } else {
        await discardSummerCourse(periodId, r.course_id)
      }
      await afterOpen()
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  async function run(action) {
    setBusy(true); setError(null)
    try { await action(); await onDone() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <tr>
      <td><strong><CourseName name={r.name} code={r.code} /></strong><div className="admin__muted">{r.code}{cycle != null && ` · Ciclo ${cycle}`}</div></td>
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
        <select className="form-select admin__groups" aria-label="Grupos" value={groups} disabled={busy || keepTeachers} onChange={e => setCount(Number(e.target.value))}>
          <option value={1}>1</option>
          <option value={2}>2</option>
        </select>
        {groups !== suggested && <div className="admin__muted">Sugerido: {suggested}</div>}
      </td>
      <td className="admin__teachers">
        {chosen.map((k, i) => (
          <TeacherSelect key={i} title={groups === 1 ? null : `Grupo ${i + 1}`} value={k} past={past} docentes={docentes}
            disabled={busy || keepTeachers} onChange={v => setPicks(p => ({ ...p, [i]: v }))} />
        ))}
        {keepTeachers && !locked && <div className="admin__muted">Fijo desde que cerró el sondeo 2.</div>}
      </td>
      <td className="admin__decision">
        <span className={`admin__state ${isOpen ? 'is-active' : ''}`}>{STATUS_LABEL[r.course_status] ?? 'En sondeo'}</span>
        {isOpen && r.has_letter && <LetterTag />}
        {isOpen && !locked && (r.has_letter ? (
          <div className="admin__letter admin__muted">
            {r.interested_count === 1 ? 'Su alumno está en la carta y quedó fijo.' : `Sus ${r.interested_count} alumnos están en la carta y quedaron fijos.`} No se cierra aunque sean menos de {r.min_interested}.{' '}
            {letterOpen && <button type="button" className="admin__discard" disabled={busy}
              onClick={() => run(() => setSummerLetter(periodId, r.course_id, false))}>Quitar carta</button>}
          </div>
        ) : r.is_low && (
          <div className="admin__letter is-missing">
            <strong>Bajo el mínimo y sin carta</strong>
            <span>Si sigue así, se cerrará.</span>
            {letterOpen
              ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAskLetter(true)}>Ya tengo la carta</Button>
              : <span>El sondeo 2 ya cerró: no se registran más cartas.</span>}
          </div>
        ))}
        {letterOpen && unsigned.length > 0 && <UnsignedStudents periodId={periodId} courseId={r.course_id} students={unsigned} onDone={onDone} />}
        {!locked && <div className="admin__actions">
          {/* Abierto: un solo botón guarda mínimo, tope y docentes. Si el docente no cambia, no se avisa otra vez a la secretaría. */}
          {isOpen ? (
            <Button size="sm" variant="primary" disabled={busy || missing || !(limitsChanged || teachersChanged)}
              onClick={() => decide(true)}>Guardar cambios</Button>
          ) : (
            <>
              <Button size="sm" variant="primary" disabled={busy || missing}
                title={missing ? 'Primero elige el docente' : undefined} onClick={() => (letterOpen && r.interested_count < min ? setAskLetter(true) : decide(true))}>Abrir curso</Button>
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
        {askLetter && (
          <LetterDialog periodId={periodId} course={r} min={isOpen ? r.min_interested : min} isOpen={isOpen} onClose={() => setAskLetter(false)}
            teachers={[...new Set((isOpen ? open.map(o => o.teacher_name) : chosen).filter(Boolean))]}
            onOpen={async () => { await openCourse(); await afterOpen() }}
            onLetter={async ids => {
              if (!isOpen) { await openCourse(); await afterOpen() }
              await setSummerLetter(periodId, r.course_id, true, ids)
              await onDone()
            }} />
        )}
      </td>
    </tr>
  )
}

export default function AdminSummer() {
  const [period, setPeriod] = useState(null)
  const [rows, setRows] = useState([])
  const [docentes, setDocentes] = useState([])
  const [history, setHistory] = useState([])
  const [openSections, setOpenSections] = useState([])
  const [unsigned, setUnsigned] = useState([])    // eligieron un curso con carta y faltan en ella
  const [catalog, setCatalog] = useState([])
  const [added, setAdded] = useState([])          // cursos sin votos que el admin trajo a la tabla
  const [timeline, setTimeline] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load(p = period) {
    if (!p) return
    const [demand, secs, noSign] = await Promise.all([getDemand(p.id), getOpenSections(p.id), getUnsignedStudents(p.id)])
    // Un curso sin alumnos ni decisión (lo quitaron todos los que lo eligieron) no se lista
    setRows(demand.filter(r => r.interested > 0 || r.course_status !== 'en_sondeo')); setOpenSections(secs); setUnsigned(noSign)
    try { setTimeline(await getSurveyTimeline(p.id)) } catch { /* sin permiso o sin datos */ }
  }

  useEffect(() => {
    let stop, gone = false
    ;(async () => {
      try {
        const p = await getActiveSummerPeriod()
        setPeriod(p)
        listDocentes().then(setDocentes, e => setError(e.message))
        listSummerCatalog().then(setCatalog, e => setError(e.message))
        getTeacherHistory().then(setHistory, e => setError(e.message))
        if (p) {
          await load(p)
          if (!gone) stop = watchDemand(() => load(p).catch(() => {}))
        }
      } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
    return () => { gone = true; stop?.() }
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
  const locked = isSummerFixed(period.current_state)
  const beforeFinal = !['cursos_confirmados', 'confirmacion_pago', 'horario_publicado', 'cerrado'].includes(period.current_state)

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
      {locked && <PaymentList period={period} demand={rows} onPeriodChange={async () => { const p = await getActiveSummerPeriod(); setPeriod(p); await load(p) }} />}
      {waitingToOpen.length > 0 && (
        <div className="alert alert--warning">
          <strong>{waitingToOpen.length === 1 ? 'Un curso sin abrir ya llegó al mínimo:' : 'Hay cursos sin abrir que ya llegaron al mínimo:'}</strong>
          {' '}{waitingToOpen.map(r => `${prettyCourseName(r.name) || r.code} (${r.interested_count} alumnos)`).join(', ')}.
          {' '}Ábrelo abajo y asigna docente, o descártalo. Si no lo abres antes de pasar a la siguiente etapa, no se abre y sus alumnos tendrán que cambiar.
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

      <CommitmentCharts single={!inSurvey1(period.current_state)} rows={rows.filter(r => chartsCourse(r, period.current_state))} />

      <Card title={`Demanda del sondeo · ${period.name}`}
        actions={rows.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => downloadSummerReport(period).catch(e => setError(e.message))}>
            Descargar reporte (Excel)
          </Button>
        )}>
        {locked ? (
          <p className="admin__muted">{isSummerFinal(period.current_state) ? 'El horario guía ya se publicó' : 'La confirmación final ya se abrió'}: los cursos y horarios son definitivos y aquí solo puedes mirar cómo quedaron.</p>
        ) : (<>
        <p className="admin__muted">
          Al abrir un curso propones 1 o 2 docentes. Si los alumnos pasan del tope, SICHA sugiere dos grupos: pueden ser
          del mismo docente o de dos distintos. La secretaría recibe un aviso y arma el horario. La sección (A, B…) la designa la facultad y sale con el horario oficial.
        </p>
        <p className="admin__muted">
          Puedes abrir o descartar cursos en cualquier momento hasta la confirmación final. El docente de un curso abierto
          se puede cambiar solo hasta que cierra el sondeo 2. Con menos alumnos que el mínimo, un curso solo se abre si tiene docente y una carta de todos sus alumnos. Las cartas y los alumnos que se suman a ellas se registran hasta que cierra el sondeo 2. Un curso descartado desaparece de la lista de los alumnos y se avisa a quienes lo habían elegido.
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
                {tableRows.map(r => <Row key={r.course_id} r={r} periodId={period.id} locked={locked} teachersFixed={areTeachersFixed(period.current_state)} letterOpen={canEditLetter(period.current_state)}
                  cycle={catalog.find(c => c.course_id === r.course_id)?.school_cycle} unsigned={unsigned.filter(s => s.course_id === r.course_id)} canRestore={beforeFinal} docentes={docentes}
                  past={history.filter(h => h.course_id === r.course_id)} open={openSections.filter(o => o.course_id === r.course_id)} onDone={() => load()} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <SummerPrices
        showCommitment={inSurvey1(period.current_state)}
        rows={rows.filter(r => r.course_status === 'confirmado')}
        hourCost={period.hour_cost}
        locked={locked}
        onHourCost={async v => { await updatePeriod(period.id, { hour_cost: v }); setPeriod(p => ({ ...p, hour_cost: v })); await load() }}
        onHours={async (courseId, v) => { await upsertSummerCourse(period.id, courseId, { weekly_hours: v }); await load() }}
      />
    </div>
  )
}
