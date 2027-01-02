import { HOUR_START, HOUR_END } from '../../../shared/schedule/constants'
import { prettyCourseName } from '../../../shared/courseName'
import { parseTime } from '../../../shared/schedule/time'

const mins = t => parseTime(t).total
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/* Horas que muestra el mapa: de 08:00 a 22:00, o más si hay una clase antes o después. En minutos */
export function mapRange(rows) {
  const slots = rows.flatMap(r => r.slots)
  const from = Math.min(8, ...slots.map(s => Math.floor(mins(s.start_time) / 60)))
  const to = Math.max(22, ...slots.map(s => Math.ceil(mins(s.end_time) / 60)))
  return { from: Math.max(HOUR_START, from) * 60, to: Math.min(HOUR_END, to) * 60 }
}

/* Clases de un día con su lugar: las que se cruzan van una al lado de otra.
   → [{ row, slot, start, end, lane, lanes }], con las horas en minutos */
export function dayClasses(rows, day) {
  const list = rows.flatMap(row => row.slots.filter(s => s.day_of_week === day).map(slot => ({ row, slot, start: mins(slot.start_time), end: mins(slot.end_time) })))
    .sort((a, b) => a.start - b.start || b.end - a.end)
  let group = [], groupEnd = 0
  const close = () => { const lanes = Math.max(0, ...group.map(c => c.lane + 1)); group.forEach(c => { c.lanes = lanes }) }
  for (const c of list) {
    if (c.start >= groupEnd) { close(); group = []; groupEnd = 0 }
    const busy = new Set(group.filter(g => g.end > c.start).map(g => g.lane))
    c.lane = 0
    while (busy.has(c.lane)) c.lane++
    group.push(c)
    groupEnd = Math.max(groupEnd, c.end)
  }
  close()
  return list
}

const nameOf = r => [prettyCourseName(r.course_name), r.group_label].filter(Boolean).join(', ')

/* Dónde cabe `course` en un día, en tramos exactos. Las mismas reglas que al agregar un bloque (summer_check_slot), menos el aula.
   → [{ start, end, label, tone: 'own' | 'no' | 'free', reasons: [] }]. Con 'free', `reasons` solo informa: ciclos distintos sí pueden cruzarse */
export function fitDay(course, rows, pairs, day, { from, to }) {
  const classes = dayClasses(rows, day)
  const cuts = [...new Set([from, to, ...classes.flatMap(c => [c.start, c.end])])].filter(m => m >= from && m <= to).sort((a, b) => a - b)
  const parts = []
  cuts.slice(0, -1).forEach((start, i) => {
    const part = { start, end: cuts[i + 1], ...fitAt(course, classes.filter(c => c.start <= start && c.end > start).map(c => c.row), pairs) }
    const last = parts.at(-1)
    if (last && last.tone === part.tone && last.reasons.join() === part.reasons.join()) last.end = part.end
    else parts.push(part)
  })
  return parts.map(p => ({ ...p, label: `${hhmm(p.start)}–${hhmm(p.end)}` }))
}

function fitAt(course, busy, pairs) {
  if (busy.some(r => r.section_id === course.section_id)) return { tone: 'own', reasons: [] }
  const no = [], info = []
  for (const r of busy) {
    const pair = pairs.get(`${course.course_id}|${r.course_id}`)
    if (r.teacher_name === course.teacher_name) no.push(`El docente dicta ${nameOf(r)}`)
    else if (pair?.cycle) no.push(`${nameOf(r)} es del mismo ciclo (${pair.cycle}.º)`)
    else if (pair?.students) info.push(`${pair.students === 1 ? '1 alumno lleva' : `${pair.students} alumnos llevan`} también ${nameOf(r)}`)
  }
  return no.length ? { tone: 'no', reasons: no } : { tone: 'free', reasons: info }
}
