import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getCoursePairs, getCoursePlans } from '../../../services/secretary.service'
import Card from '../../../components/Card'
import Button from '../../../components/Button'
import { DAYS } from '../../../shared/schedule/constants'
import { prettyCourseName } from '../../../shared/courseName'
import { dayClasses, fitDay, mapRange } from './scheduleMap'

const SCHOOLS = { EPIES: 'Estadística', EPIEC: 'Económica' }
const FIT = { own: '● Ya tiene clase', no: '✕ No se puede', free: '✓ Libre' }
const FIXED = ['confirmacion_pago', 'horario_publicado', 'cerrado']     // ya no se agregan bloques
const scheduleLink = r => `/secretaria/horarios/${encodeURIComponent(r.teacher_name)}`

const HOUR_PX = 48
const LANE_PX = 92          // ancho mínimo de cada curso cuando varios van a la misma hora

/* Semana con las horas a la izquierda. `renderDay(día, place)`: place(inicio, fin) da la posición exacta; `lanes`: cursos a la vez por día */
function WeekMap({ range, label, lanes = [], renderDay }) {
  const hours = Array.from({ length: (range.to - range.from) / 60 }, (_, i) => range.from / 60 + i)
  const place = (start, end) => ({ top: (start - range.from) / 60 * HOUR_PX, height: (end - start) / 60 * HOUR_PX - 2 })
  return (
    <div className="map__scroll">
      <div className="map" role="group" aria-label={label} style={{ gridTemplateColumns: `48px ${DAYS.map((_, i) => `minmax(${Math.max(104, (lanes[i] ?? 1) * LANE_PX)}px, 1fr)`).join(' ')}` }}>
        <div className="map__hours" aria-hidden="true" style={{ height: hours.length * HOUR_PX }}>
          {hours.map((h, i) => <span key={h} style={{ top: i * HOUR_PX }}>{String(h).padStart(2, '0')}:00</span>)}
        </div>
        {DAYS.map((d, i) => (
          <section key={d} className="map__day" aria-label={d}>
            <h4>{d}</h4>
            <div className="map__body" style={{ height: hours.length * HOUR_PX, backgroundSize: `100% ${HOUR_PX}px` }}>{renderDay(i + 1, place)}</div>
          </section>
        ))}
      </div>
    </div>
  )
}

/* Verano: todos los cursos abiertos en una sola semana, y en qué horas cabe un curso. Solo cuenta lo guardado. */
export default function ScheduleMap({ period, rows }) {
  const [plans, setPlans] = useState(new Map())     // course_id → [{ school, cycle }]
  const [pairs, setPairs] = useState(null)          // 'a|b' → { cycle, students }
  const [error, setError] = useState(null)
  const [school, setSchool] = useState('')
  const [cycle, setCycle] = useState('')
  const [target, setTarget] = useState('')

  useEffect(() => {
    let alive = true
    Promise.all([getCoursePlans(rows.map(r => r.course_id)), getCoursePairs(period.id)])
      .then(([p, q]) => { if (alive) { setPlans(p); setPairs(q); setError(null) } }, e => alive && setError(e.message))
    return () => { alive = false }
  }, [period.id, rows])

  const range = useMemo(() => mapRange(rows), [rows])
  const plansOf = r => plans.get(r.course_id) ?? []
  const cycleText = r => new Intl.ListFormat('es').format([...new Set(plansOf(r).map(p => p.cycle))].sort((a, b) => a - b).map(c => `${c}.º`))
  const cycles = [...new Set([...plans.values()].flat().map(p => p.cycle))].sort((a, b) => a - b)
  const shown = rows.filter(r => (!school && !cycle) || plansOf(r).some(p => (!school || p.school === school) && (!cycle || p.cycle === Number(cycle))))
  const byDay = DAYS.map((_, i) => dayClasses(shown, i + 1))
  const schoolClass = r => { const s = new Set(plansOf(r).map(p => p.school)); return s.size === 1 ? [...s][0].toLowerCase() : s.size ? 'both' : '' }
  const choices = rows.filter(r => r.teacher_name)
  const course = choices.find(r => r.section_id === target)
  const optionText = r => [`${prettyCourseName(r.course_name)}${r.group_label ? `, ${r.group_label}` : ''}`, cycleText(r)].filter(Boolean).join(' · ')

  return (
    <>
      {error && <div className="alert alert--error" role="alert">No se pudo cargar el mapa de horarios. {error}</div>}
      <Card title="Mapa general de horarios">
        <p className="u-muted" style={{ marginTop: 0 }}>Cada curso ocupa su hora exacta; los que se cruzan salen uno al lado del otro. Solo salen los bloques guardados. Toca un curso para abrir su horario.</p>
        <div className="board__filters">
          <select className="form-select" aria-label="Escuela" value={school} onChange={e => setSchool(e.target.value)}>
            <option value="">Todas las escuelas</option>
            {Object.entries(SCHOOLS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="form-select" aria-label="Ciclo" value={cycle} onChange={e => setCycle(e.target.value)}>
            <option value="">Todos los ciclos</option>
            {cycles.map(c => <option key={c} value={c}>{c}.º ciclo</option>)}
          </select>
        </div>
        <div className="map__legend">
          <span><i className="is-epies" />Estadística</span><span><i className="is-epiec" />Económica</span><span><i className="is-both" />Las dos escuelas</span>
          <span><i className="is-draft" />Borrador: aún no se comparte</span>
        </div>
        <WeekMap range={range} label="Cursos por día y hora" lanes={byDay.map(list => Math.max(1, ...list.map(c => c.lanes)))} renderDay={(day, place) => byDay[day - 1].map(({ row: r, slot, start, end, lane, lanes }) => {
          const time = `${slot.start_time}–${slot.end_time}`
          const detail = [time, r.group_label, cycleText(r), slot.classroom_name ?? 'sin aula', r.stage === 'draft' && 'borrador', r.stage === 'returned' && 'por corregir'].filter(Boolean).join(' · ')
          return (
            <Link key={`${r.section_id}-${slot.start_time}`} to={scheduleLink(r)} title={`${prettyCourseName(r.course_name)} · ${detail}`}
              className={`map__course is-${schoolClass(r)} ${['draft', 'returned'].includes(r.stage) ? 'is-draft' : ''}`}
              style={{ ...place(start, end), left: `calc(${lane / lanes * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}>
              <strong>{prettyCourseName(r.course_name)}</strong>
              <span>{detail}</span>
            </Link>
          )
        })} />
      </Card>

      {!FIXED.includes(period.state) && choices.length > 0 && (
        <Card title="Buscar una hora libre">
          <p className="u-muted" style={{ marginTop: 0 }}>Elige un curso y mira dónde cabe, con las mismas reglas que «Agregar bloque». El aula se revisa al agregarlo.</p>
          <div className="board__filters">
            <select className="form-select map__target" aria-label="Buscar hora para" value={target} onChange={e => setTarget(e.target.value)}>
              <option value="">Elige un curso</option>
              {choices.map(r => <option key={r.section_id} value={r.section_id}>{optionText(r)}</option>)}
            </select>
            {course && <Link to={scheduleLink(course)}><Button size="sm">Ir a su horario</Button></Link>}
          </div>
          {course && pairs && (
            <WeekMap range={range} label={`Horas libres para ${optionText(course)}`} renderDay={(day, place) => fitDay(course, rows, pairs, day, range).map(p => (
              <div key={p.start} className={`map__fit is-${p.tone}`} style={place(p.start, p.end)} title={[p.label, ...p.reasons].join(' · ')}>
                <strong>{p.tone === 'free' && p.reasons.length ? '✓ Se puede' : FIT[p.tone]}</strong>
                <span>{p.label}</span>
                {p.reasons.map(t => <span key={t}>{t}</span>)}
              </div>
            ))} />
          )}
        </Card>
      )}
    </>
  )
}
