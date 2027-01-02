import { supabase } from './supabase'
import { splitName } from '../shared/splitName'

const FIELDS = ['first_names', 'paternal_surname', 'maternal_surname']
const pickNames = r => Object.fromEntries(FIELDS.map(k => [k, r[k] ?? '']))
/* Los tres campos ya revisados, o el nombre completo separado por SICHA */
const namesOf = r => (r.first_names ? pickNames(r) : splitName(r.full_name, r.email))

async function rpc(name, params) {
  const { data, error } = await supabase.rpc(name, params)
  if (error) throw error
  return data
}
const toParams = n => ({ p_first_names: n.first_names, p_paternal: n.paternal_surname, p_maternal: n.maternal_surname })

export async function getSchools() {
  const { data, error } = await supabase.from('schools').select('id, code, name').order('name')
  if (error) throw error
  return data
}

/* Alumno: sus datos, si ya los revisó y su aviso pendiente. closes_at: hasta cuándo puede avisar errores, si ya hay fecha */
export async function getMyData() {
  const [rows, closesAt] = await Promise.all([rpc('my_data'), rpc('my_data_deadline')])
  const r = rows?.[0]
  return r ? { closes_at: closesAt, is_closed: Boolean(closesAt) && new Date(closesAt) <= new Date(), code: r.code, school_id: r.school_id, checked_at: r.checked_at, report: r.report, names: namesOf(r) } : null
}
export const confirmMyData = names => rpc('confirm_my_data', toParams(names))
export const reportMyData = ({ names, schoolId, note }) => rpc('report_my_data', { ...toParams(names), p_school_id: schoolId, p_note: note || null })

/* Administrador: avisos por atender */
export async function getDataReports() {
  return (await rpc('data_reports') ?? []).map(r => ({ ...r, names: namesOf(r) }))
}
export const resolveDataReport = (studentId, accept) => rpc('resolve_data_report', { p_student_id: studentId, p_accept: accept })
