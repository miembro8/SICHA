import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getCoursePairs, getCoursePlans } from '../../../services/secretary.service'
import Card from '../../../components/Card'
import Button from '../../../components/Button'
import { DAYS } from '../../../shared/schedule/constants'
import { prettyCourseName } from '../../../shared/courseName'
import { classesAt, fitAt, timeBands } from './scheduleMap'

const SCHOOLS = { EPIES: 'Estadística', EPIEC: 'Económica' }
const FIT = { own: '● Ya tiene clase', no: '✕ No se puede', warn: '! Se puede, con aviso', free: '✓ Libre' }
const FIXED = ['confirmacion_pago', 'horario_publicado', 'cerrado']     // ya no se agregan bloques
const scheduleLink = r => `/secretaria/horarios/${encodeURIComponent(r.teacher_name)}`

function MapTable({ bands, label, children }) {
  return (
    <div className="map__scroll">
      <table className="map" aria-label={label}>
        <thead><tr><th scope="col" aria-label="Hora" />{DAYS.map(d => <th key={d} scope="col">{d}</th>)}</tr></thead>
        <tbody>
          {bands.map(b => (
            <tr key={b.start}>
              <th scope="row">{b.start}<br />{b.end}</th>
              {DAYS.map((d, i) => children(i + 1, b))}
            </tr>
          ))}
        </tbody>
      </table>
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

  const bands = useMemo(() => timeBands(rows), [rows])
  const plansOf = r => plans.get(r.course_id) ?? []
  const cycleText = r => new Intl.ListFormat('es').format([...new Set(plansOf(r).map(p => p.cycle))].sort((a, b) => a - b).map(c => `${c}.º`))
  const cycles = [...new Set([...plans.values()].flat().map(p => p.cycle))].sort((a, b) => a - b)
  const shown = rows.filter(r => (!school && !cycle) || plansOf(r).some(p => (!school || p.school === school) && (!cycle || p.cycle === Number(cycle))))
  const schoolClass = r => { const s = new Set(plansOf(r).map(p => p.school)); return s.size === 1 ? [...s][0].toLowerCase() : s.size ? 'both' : '' }
  const choices = rows.filter(r => r.teacher_name)
  const course = choices.find(r => r.section_id === target)
  const optionText = r => [`${prettyCourseName(r.course_name)}${r.group_label ? `, ${r.group_label}` : ''}`, cycleText(r)].filter(Boolean).join(' · ')

  return (
    <>
      {error && <div className="alert alert--error" role="alert">No se pudo cargar el mapa de horarios. {error}</div>}
      <Card title="Mapa general de horarios">
        <p className="u-muted" style={{ marginTop: 0 }}>Cada casilla muestra los cursos de esa hora; mientras más sombreada, más cursos a la vez. Solo salen los bloques guardados. Toca un curso para abrir su horario.</p>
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
        <MapTable bands={bands} label="Cursos por día y hora">
          {(day, band) => {
            const list = classesAt(shown, day, band)
            return (
              <td key={day} className={`map__n${Math.min(list.length, 4)}`}>
                {list.map(({ row: r, slot, time }) => (
                  <Link key={`${r.section_id}-${slot.start_time}`} to={scheduleLink(r)} className={`map__course is-${schoolClass(r)} ${['draft', 'returned'].includes(r.stage) ? 'is-draft' : ''}`}>
                    <strong>{prettyCourseName(r.course_name)}</strong>
                    <span>{[r.group_label, cycleText(r), slot.classroom_name ?? 'sin aula', time, r.stage === 'draft' && 'borrador', r.stage === 'returned' && 'por corregir'].filter(Boolean).join(' · ')}</span>
                  </Link>
                ))}
              </td>
            )
          }}
        </MapTable>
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
            <MapTable bands={bands} label={`Horas libres para ${optionText(course)}`}>
              {(day, band) => {
                const fit = fitAt(course, rows, pairs, day, band)
                return (
                  <td key={day} className={`map__fit is-${fit.tone}`}>
                    <strong>{FIT[fit.tone]}</strong>
                    {fit.reasons.map(t => <span key={t}>{t}</span>)}
                  </td>
                )
              }}
            </MapTable>
          )}
        </Card>
      )}
    </>
  )
}
