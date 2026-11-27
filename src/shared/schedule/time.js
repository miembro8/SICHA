import { HOUR_START, ROW_HEIGHT, HOUR_END } from './constants'

export function parseTime(t) {
  if (!t) return { h: 0, m: 0, total: 0 }
  const [h, m] = String(t).slice(0, 5).split(':').map(Number)
  return { h, m, total: h * 60 + m }
}

export function formatTime(t) {
  const { h, m } = parseTime(t)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function topFromTime(t) {
  const { total } = parseTime(t)
  return ((total - HOUR_START * 60) / 60) * ROW_HEIGHT
}

export function heightFromRange(start, end) {
  const a = parseTime(start).total
  const b = parseTime(end).total
  return ((b - a) / 60) * ROW_HEIGHT
}

export function overlapHours(aStart, aEnd, bStart, bEnd) {
  const a1 = parseTime(aStart).total
  const a2 = parseTime(aEnd).total
  const b1 = parseTime(bStart).total
  const b2 = parseTime(bEnd).total
  const start = Math.max(a1, b1)
  const end = Math.min(a2, b2)
  if (end <= start) return 0
  return (end - start) / 60
}

export function getTodayName() {
  const map = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado']
  return map[new Date().getDay()]
}

export const TOTAL_ROWS = HOUR_END - HOUR_START
