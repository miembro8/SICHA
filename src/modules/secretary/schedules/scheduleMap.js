import { HOUR_START, HOUR_END } from '../../../shared/schedule/constants'
import { prettyCourseName } from '../../../shared/courseName'

const pad = h => `${String(h).padStart(2, '0')}:00`
const overlaps = (s, band) => s.start_time < band.end && s.end_time > band.start

/* Franjas de 2 horas de 08:00 a 22:00. Las de antes o después salen solo si hay una clase ahí */
export function timeBands(rows) {
  const slots = rows.flatMap(r => r.slots)
  const bands = []
  for (let h = HOUR_START; h < HOUR_END; h += 2) {
    const band = { start: pad(h), end: pad(Math.min(h + 2, HOUR_END)) }
    if ((h >= 8 && h < 22) || slots.some(s => overlaps(s, band))) bands.push(band)
  }
  return bands
}

/* Clases que tocan una franja: [{ row, slot, time }]. `time` solo si no la llena justo */
export function classesAt(rows, day, band) {
  return rows.flatMap(row => row.slots.filter(s => s.day_of_week === day && overlaps(s, band)).map(slot => ({
    row, slot, time: slot.start_time === band.start && slot.end_time === band.end ? null : `${slot.start_time}–${slot.end_time}`
  })))
}

const nameOf = r => [prettyCourseName(r.course_name), r.group_label].filter(Boolean).join(', ')

/* ¿Cabe `course` en esa franja? Las mismas reglas que al agregar un bloque (summer_check_slot), menos el aula.
   → { tone: 'own' | 'no' | 'warn' | 'free', reasons: [] } */
export function fitAt(course, rows, pairs, day, band) {
  const found = classesAt(rows, day, band)
  const own = found.filter(f => f.row.section_id === course.section_id)
  const when = f => (f.time ? `, de ${f.time.replace('–', ' a ')}` : '')
  if (own.length) return { tone: 'own', reasons: own.filter(f => f.time).map(f => f.time) }
  const no = [], warn = []
  for (const f of found) {
    const pair = pairs.get(`${course.course_id}|${f.row.course_id}`)
    if (f.row.teacher_name === course.teacher_name) no.push(`El docente dicta ${nameOf(f.row)}${when(f)}`)
    else if (pair?.cycle) no.push(`${nameOf(f.row)} es del mismo ciclo (${pair.cycle}.º)${when(f)}`)
    else if (pair?.students) warn.push(`${pair.students === 1 ? '1 alumno lleva' : `${pair.students} alumnos llevan`} también ${nameOf(f.row)}${when(f)}`)
  }
  return no.length ? { tone: 'no', reasons: no } : warn.length ? { tone: 'warn', reasons: warn } : { tone: 'free', reasons: [] }
}
