import { RULES } from './constants'
import { overlapHours, formatTime } from './time'

export function detectConflicts(sections) {
  const slots = []
  sections.forEach(sec => {
    (sec.slots ?? []).forEach(slot => {
      slots.push({
        ...slot,
        sectionId: sec.section_id,
        sectionCode: sec.section_code,
        courseCode: sec.course_code,
        courseName: sec.course_name
      })
    })
  })

  let totalTT = 0
  let totalTP = 0
  let totalGlobal = 0
  const pairs = []

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], b = slots[j]
      if (a.sectionId === b.sectionId) continue
      if (a.day_of_week !== b.day_of_week) continue

      const h = overlapHours(a.start_time, a.end_time, b.start_time, b.end_time)
      if (h <= 0) continue

      totalGlobal += h

      const isTT = a.category === 'Teoria' && b.category === 'Teoria'
      const isTP = (a.category === 'Teoria') !== (b.category === 'Teoria')
      if (isTT) totalTT += h
      if (isTP) totalTP += h

      pairs.push({
        a: { course: a.courseCode, section: a.sectionCode, day: a.day_of_week,
             start: a.start_time, end: a.end_time, category: a.category },
        b: { course: b.courseCode, section: b.sectionCode, day: b.day_of_week,
             start: b.start_time, end: b.end_time, category: b.category },
        hours: h,
        type: isTT ? 'T-T' : isTP ? 'T-P' : 'P-P'
      })
    }
  }

  const hasTT = totalTT > 0
  const hasTP = totalTP > 0
  const rules = []
  let valid = true

  if (hasTT && hasTP) {
    const ok = totalTT <= RULES.COMBINED_TT_MAX
            && totalTP <= RULES.COMBINED_TP_MAX
            && totalGlobal <= RULES.GLOBAL_MAX
    valid = valid && ok
    rules.push({
      key: 'combined',
      label: 'Combinación T-T + T-P',
      detail: `T-T ${totalTT.toFixed(1)}h / ${RULES.COMBINED_TT_MAX}h · `
            + `T-P ${totalTP.toFixed(1)}h / ${RULES.COMBINED_TP_MAX}h`,
      passed: ok
    })
  } else if (hasTT) {
    const ok = totalTT <= RULES.TT_ONLY_MAX
    valid = valid && ok
    rules.push({
      key: 'tt',
      label: 'Teoría–Teoría',
      detail: `${totalTT.toFixed(1)}h de ${RULES.TT_ONLY_MAX}h permitidas`,
      passed: ok
    })
  } else if (hasTP) {
    const ok = totalTP <= RULES.TP_ONLY_MAX
    valid = valid && ok
    rules.push({
      key: 'tp',
      label: 'Teoría–Práctica/Laboratorio',
      detail: `${totalTP.toFixed(1)}h de ${RULES.TP_ONLY_MAX}h permitidas`,
      passed: ok
    })
  } else {
    rules.push({
      key: 'none',
      label: 'Sin cruces',
      detail: 'No hay solapamientos entre secciones',
      passed: true
    })
  }

  if (totalGlobal > 0) {
    const ok = totalGlobal <= RULES.GLOBAL_MAX
    valid = valid && ok
    rules.push({
      key: 'global',
      label: 'Total de cruces',
      detail: `${totalGlobal.toFixed(1)}h de ${RULES.GLOBAL_MAX}h permitidas`,
      passed: ok
    })
  }

  return {
    valid,
    totalTT,
    totalTP,
    totalGlobal,
    conflicts: pairs.map(p => ({
      ...p,
      label: `${formatTime(p.a.start)}–${formatTime(p.a.end)} · ${p.hours.toFixed(1)}h`
    })),
    rules
  }
}
