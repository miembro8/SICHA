import { groupLabels } from '../shared/summerGroups'
import { supabase } from './supabase'
import { getActivePeriod } from './periods.service'

export const getActiveSummerPeriod = () => getActivePeriod('verano')

/* Créditos oficiales (cargados del Excel) */
export async function getStudentCreditsRecord(studentCode) {
  if (!studentCode) return null
  const { data, error } = await supabase
    .from('student_records')
    .select('total_credits_approved, last_period_code')
    .eq('student_code', studentCode)
    .maybeSingle()
  if (error) throw error
  return data
}

/* Contexto académico: créditos, ciclo relativo */
export async function getMyAcademicContext(periodId) {
  const { data, error } = await supabase.rpc('my_academic_context', { p_period_id: periodId ?? null })
  if (error) throw error
  return data?.[0] ?? null
}

/* Cursos que el alumno puede llevar según su ciclo relativo */
export async function getCoursesForStudent({ periodId } = {}) {
  const { data, error } = await supabase.rpc('my_eligible_courses', { p_period_id: periodId ?? null })
  if (error) throw error
  return (data ?? []).map(row => ({
    course_id:     row.course_id,
    course_code:   row.course_code,
    course_name:   row.course_name,
    credits:       row.credits,
    cycle_in_plan: row.cycle,
    course_type:   row.course_type,
    prerequisites: (row.prerequisites ?? []).map(p => ({
      prerequisite_id:   p.id,
      prerequisite_code: p.code,
      prerequisite_name: p.name
    }))
  }))
}

/* Sondeo guardado, en el formato de la interfaz */
export async function getSurvey(studentId, periodId) {
  const { data, error } = await supabase
    .from('summer_surveys')
    .select(`
      id, declared_recent_credits, submitted_at,
      summer_selections (
        id, course_id, priority, commitment, withdrawn_at, signature_pending,
        courses!summer_selections_course_id_fkey (id, code, name, credits),
        summer_selection_prereqs (
          prerequisite_id, declared_approved,
          prerequisite:courses!summer_selection_prereqs_prerequisite_id_fkey (id, code, name)
        )
      )
    `)
    .eq('student_id', studentId)
    .eq('period_id', periodId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return {
    id: data.id,
    credits_approved: data.declared_recent_credits,
    submitted_at: data.submitted_at,
    survey_courses: [...(data.summer_selections ?? [])]
      .sort((a, b) => a.priority - b.priority)
      .map(s => ({
        id: s.id,
        course_id: s.course_id,
        position: s.priority,
        commitment: s.commitment,
        signature_pending: s.signature_pending,
        withdrawn: s.withdrawn_at != null,
        courses: s.courses,
        survey_course_prerequisites: s.summer_selection_prereqs ?? []
      }))
  }
}

/* Guarda solo los créditos declarados (sin cursos todavía) */
export async function saveSurveyCredits(periodId, credits) {
  const { error } = await supabase.rpc('submit_summer_survey', {
    p_period_id: periodId,
    p_declared_recent_credits: credits,
    p_courses: null   // null = solo créditos; no toca los cursos ya elegidos
  })
  if (error) throw error
}

export async function submitSurvey({ periodId, credits, courses }) {
  const { data, error } = await supabase.rpc('submit_summer_survey', {
    p_period_id: periodId,
    p_declared_recent_credits: credits,
    p_courses: courses.map(c => ({
      course_id:     c.course_id,
      priority:      c.position,
      commitment:    c.commitment,
      prerequisites: c.prerequisites
    }))
  })
  if (error) throw error
  return data
}

export async function removeSurveyCourse(periodId, courseId) {
  const { error } = await supabase.rpc('remove_summer_selection', {
    p_period_id: periodId,
    p_course_id: courseId
  })
  if (error) throw error
}

/* Cursos del plan de estudios vigente de una escuela (para filtrar la demanda) */
const planCourseIds = new Map()   // el plan no cambia durante la visita: se pide una sola vez
export async function getPlanCourseIds(schoolId) {
  if (planCourseIds.has(schoolId)) return planCourseIds.get(schoolId)
  const { data, error } = await supabase
    .from('v_plan_courses')
    .select('course_id')
    .eq('school_id', schoolId)
  if (error) throw error
  const ids = new Set((data ?? []).map(r => r.course_id))
  planCourseIds.set(schoolId, ids)
  return ids
}

/* Demanda (cuenta pública, sin datos personales) */
export async function getDemand(periodId) {
  const { data, error } = await supabase
    .from('v_summer_demand')
    .select('*')
    .eq('period_id', periodId)
    .order('interested', { ascending: false })
  if (error) throw error
  return (data ?? []).map(r => ({
    ...r,
    code: r.course_code,
    name: r.course_name,
    interested_count: r.interested,
    threshold: r.min_interested,
    is_low: r.interested < r.min_interested,
    sections_projected: r.projected_sections,
    is_full: false
  }))
}

/* Cursos que se abren con carta (course_id), aunque no lleguen al mínimo */
export async function getLetterCourseIds(periodId) {
  const { data, error } = await supabase
    .from('summer_course_settings').select('course_id').eq('period_id', periodId).not('letter_at', 'is', null)
  if (error) throw error
  return new Set((data ?? []).map(r => r.course_id))
}

/* Decisiones del admin que cambian el sondeo 1: cursos con carta y cursos que no se abren (course_id) */
export async function getSurveyCourseFlags(periodId) {
  const { data, error } = await supabase
    .from('summer_course_settings').select('course_id, letter_at, status').eq('period_id', periodId)
  if (error) throw error
  const ids = rows => new Set(rows.map(r => r.course_id))
  return { letters: ids(data.filter(r => r.letter_at)), discarded: ids(data.filter(r => r.status === 'descartado')) }
}

/* Alumnos distintos con al menos un curso elegido (un alumno puede elegir varios) */
export async function getInterestedStudents(periodId, schoolId = null) {
  const { data, error } = await supabase.rpc('summer_interested_students', {
    p_period_id: periodId, p_school_id: schoolId
  })
  if (error) throw error
  return data ?? 0
}

/* Cursos que se abrirán */
export async function getConfirmedCourses(periodId) {
  const { data, error } = await supabase
    .from('summer_course_settings')
    .select('course_id, sections_opened, updated_at, courses (id, code, name, credits)')
    .eq('period_id', periodId)
    .eq('status', 'confirmado')
    .order('updated_at')
  if (error) throw error
  return (data ?? []).map(r => ({
    id: r.course_id,
    course_id: r.course_id,
    sections_count: r.sections_opened ?? 1,
    courses: r.courses
  }))
}

/* Día de Lima (AAAA-MM-DD): la base guarda las fechas en hora universal,
   donde a las 7 p. m. de Lima ya es el día siguiente */
const LIMA_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
})

/* Respuestas del sondeo por día de Lima (para la curva del admin) */
export async function getSurveyTimeline(periodId) {
  const { data, error } = await supabase
    .from('summer_surveys')
    .select('submitted_at')
    .eq('period_id', periodId)
    .order('submitted_at')
  if (error) throw error
  const byDay = new Map()
  for (const r of data ?? []) {
    const k = LIMA_DAY.format(new Date(r.submitted_at))
    byDay.set(k, (byDay.get(k) ?? 0) + 1)
  }
  let acc = 0
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, n]) => {
    acc += n
    const [, m, d] = day.split('-')
    return { label: `${d}/${m}`, value: acc, daily: n }
  })
}

/* ---------- Reporte del sondeo (admin): CSV que abre Excel ----------
   Una fila por curso con interesados por escuela, mínimo, decisión,
   grupos y docente. No incluye datos personales de los alumnos. */
export async function downloadSummerReport(period) {
  const [demand, sel, secs] = await Promise.all([
    getDemand(period.id),
    supabase.from('summer_selections')
      .select('course_id, priority, round, commitment, summer_surveys!inner (id, period_id, profiles (schools (code)))')
      .eq('summer_surveys.period_id', period.id)
      .is('withdrawn_at', null).eq('signature_pending', false),   // solo quienes siguen interesados y ya cuentan
    supabase.from('sections')
      .select('course_id, code, teacher_name, is_open')
      .eq('period_id', period.id)
  ])
  if (sel.error) throw sel.error
  if (secs.error) throw secs.error

  const bySchool = {}
  for (const r of sel.data ?? []) {
    const school = r.summer_surveys?.profiles?.schools?.code ?? 'SIN ESCUELA'
    const k = r.course_id
    bySchool[k] ??= { EPIES: 0, EPIEC: 0, otros: 0, p1: 0, sure: 0, optional: 0 }
    if (school === 'EPIES' || school === 'EPIEC') bySchool[k][school]++
    else bySchool[k].otros++
    if (r.priority === 1 && r.round === 1) bySchool[k].p1++
    if (r.commitment === 'seguro') bySchool[k].sure++
    if (r.commitment === 'opcional') bySchool[k].optional++
  }
  const sectionsOf = id => (secs.data ?? []).filter(s => s.course_id === id && s.is_open)

  const DEC = { confirmado: 'Se abre', descartado: 'No se abre' }
  const header = ['Código', 'Curso', 'Créditos', 'Interesados', 'EPIES', 'EPIEC', 'Como 1.ª opción', 'Sí o sí (sondeo 1)', 'Opcional (sondeo 1)', 'Horas por semana', 'Monto total', 'Monto por alumno',
                  'Mínimo', 'Tope por grupo', 'Situación', 'Decisión', 'Grupos', 'Docentes propuestos']
  const rows = demand.map(r => {
    const b = bySchool[r.course_id] ?? { EPIES: 0, EPIEC: 0, p1: 0, sure: 0, optional: 0 }
    const ss = sectionsOf(r.course_id)
    return [r.course_code, r.course_name, r.credits, r.interested, b.EPIES, b.EPIEC, b.p1, b.sure, b.optional,
            r.weekly_hours, r.price_total, r.price_per_student,
            r.min_interested, r.section_capacity,
            r.interested >= r.min_interested ? 'Mínimo alcanzado' : r.has_letter ? 'Bajo el mínimo, con carta' : 'Bajo el mínimo',
            DEC[r.course_status] ?? 'Sin decidir',
            ss.length || '',
            [...new Set(ss.map(s => s.teacher_name).filter(Boolean))].join(', ')]
  })
  const students = new Set((sel.data ?? []).map(r => r.summer_surveys?.id)).size
  const meta = [
    [`Reporte del sondeo de verano · ${period.name} (${period.code})`],
    [`Generado: ${new Date().toLocaleString('es-PE', { timeZone: 'America/Lima' })}`],
    [`Alumnos con al menos un curso: ${students} · Cursos elegidos en total: ${(sel.data ?? []).length}`],
    []
  ]
  const esc = v => {
    const t = String(v ?? '')
    return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  const csv = [...meta, header, ...rows].map(line => line.map(esc).join(';')).join('\r\n')
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `reporte-verano-${period.code.replace(/\s+/g, '-')}.csv`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/* ---------- Sondeo 2: horario propuesto y decisión del alumno ---------- */

/* Mis cursos de verano con el horario propuesto (o aprobado) de cada uno */
export async function getMySummerPlan(periodId) {
  const { data, error } = await supabase.rpc('my_summer_plan', { p_period_id: periodId })
  if (error) throw error
  const byCourse = new Map()
  for (const r of data ?? []) {
    if (!byCourse.has(r.course_id)) {
      byCourse.set(r.course_id, {
        course_id: r.course_id, course_code: r.course_code, course_name: r.course_name,
        credits: r.credits, withdrawn: r.withdrawn, course_status: r.course_status,
        interested: r.interested, min_interested: r.min_interested,
        source: null, groups: []
      })
    }
    const c = byCourse.get(r.course_id)
    if (r.day_of_week) {
      c.source = c.source ?? r.source
      let g = c.groups.find(x => x.key === r.section_code)
      if (!g) c.groups.push(g = { key: r.section_code, teacher_name: r.teacher_name, slots: [] })
      g.slots.push({
        day_of_week: r.day_of_week,
        start_time: String(r.start_time).slice(0, 5), end_time: String(r.end_time).slice(0, 5),
        category: r.category, classroom_name: r.classroom_name
      })
    }
  }
  for (const c of byCourse.values()) {
    c.groups.sort((a, b) => a.key.localeCompare(b.key))
    groupLabels(c.groups.map(g => g.teacher_name)).forEach((label, i) => { c.groups[i].label = label })
  }
  return [...byCourse.values()]
}

/* Cursos que elegí y que el administrador descartó */
export async function getMyDiscardedCourses(periodId) {
  return (await getMySummerPlan(periodId)).filter(c => !c.withdrawn && c.course_status === 'descartado')
}

/* Sondeo 2: cursos que le corresponden al alumno, primero los abiertos, con docente y horario.
   `locked`: en el plazo de cambio, curso que ya tenía y no se puede quitar. */
export async function getRound2Options(periodId) {
  const { data, error } = await supabase.rpc('summer_round2_options', { p_period_id: periodId })
  if (error) throw error
  return (data ?? []).map(r => ({
    ...r,
    cycle_in_plan: r.cycle,
    prerequisites: (r.prerequisites ?? []).map(p => ({
      prerequisite_id: p.id, prerequisite_code: p.code, prerequisite_name: p.name,
      declared_approved: (r.declared_prereqs ?? []).includes(p.id)
    })),
    sections: (r.sections ?? []).map(sec => ({
      ...sec,
      slots: sec.slots.map(sl => ({
        ...sl, start_time: String(sl.start_time).slice(0, 5), end_time: String(sl.end_time).slice(0, 5)
      }))
    }))
  }))
}

/* Cuántos cursos puede reemplazar porque no llegaron al mínimo (0 si no le toca) */
export async function getChangeSlots(periodId) {
  const { data, error } = await supabase.rpc('summer_change_slots', { p_period_id: periodId })
  if (error) throw error
  return data ?? 0
}

export async function saveRound2Credits(periodId, credits) {
  const { error } = await supabase.rpc('save_summer_round2_credits', {
    p_period_id: periodId, p_declared_recent_credits: credits
  })
  if (error) throw error
}

export async function submitRound2(periodId, courses) {
  const { data, error } = await supabase.rpc('submit_summer_round2', {
    p_period_id: periodId,
    p_courses: courses.map(c => ({
      course_id: c.course_id,
      prerequisites: c.prerequisites.map(p => ({
        prerequisite_id: p.prerequisite_id, declared_approved: p.declared_approved === true
      }))
    }))
  })
  if (error) throw error
  return data
}

/* Mi registro del sondeo: créditos declarados y cuándo respondí el sondeo 2 y el plazo de cambio (null si no participé) */
export async function getMySurveyRecord(periodId, studentId) {
  const { data, error } = await supabase
    .from('summer_surveys')
    .select('declared_recent_credits, final_confirmed_at, change_confirmed_at, summer_selections (course_id, signature_pending)')
    .eq('period_id', periodId)
    .eq('student_id', studentId)
    .maybeSingle()
  if (error) throw error
  return data ?? null
}

/* ---------- Confirmación final ---------- */

/* Mis cursos de la confirmación final. keeps: sigo en él; has_letter; answer: sin_decidir | confirmo | sin_confirmar (falta
   aprobar mi firma) | sigue (aprobada) | descarto | no_decidio | no_respondio | curso_cerrado */
export async function getMyPaymentCourses(periodId) {
  const { data, error } = await supabase.rpc('my_payment_courses', { p_period_id: periodId })
  if (error) throw error
  return data ?? []
}

/* Docente y horario de cada uno de mis cursos: course_id → [{ label, teacher_name, slots }] */
export async function getMyCourseGroups(periodId) {
  return new Map((await getMySummerPlan(periodId)).map(c => [c.course_id, c.groups]))
}

/* Los datos con los que saldrá mi orden de pago; null si el administrador todavía no los muestra */
export async function getMyOrderData(periodId) {
  const { data, error } = await supabase.rpc('my_summer_order_data', { p_period_id: periodId })
  if (error) throw error
  return data?.[0] ?? null
}

/* WhatsApp para corregir los datos de la orden: 9 números, o null */
export async function getSummerContact() {
  const { data, error } = await supabase.rpc('my_summer_contact')
  if (error) throw error
  return data
}
export async function setSummerContact(phone) {
  const { error } = await supabase.rpc('set_summer_contact', { p_phone: phone })
  if (error) throw error
}

/* Confirma los cursos de `keepIds` y descarta los demás. Una sola vez */
export async function decidePayment(periodId, keepIds) {
  const { error } = await supabase.rpc('decide_summer_payment', { p_period_id: periodId, p_keep: keepIds })
  if (error) throw error
}
