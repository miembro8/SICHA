/* Respuestas del formulario de Google (Excel de la hoja de cálculo) cruzadas con la lista de SICHA.
   Todo pasa en el navegador del administrador: estos datos personales no se envían ni se guardan en SICHA. */
import { prettyCourseName } from '../../shared/courseName'

const plain = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const clean = t => String(t ?? '').replace(/\s+/g, ' ').trim()

// Columnas por su título, con o sin número delante. El orden importa: «Dirección de correo electrónico» es el correo
const COLUMNS = [
  ['file', 'Consentimiento de pago firmado', h => h.includes('consentimiento')],
  ['email', 'Correo', h => /correo|e-?mail/.test(h)],
  ['code', 'Código UNI', h => h.includes('codigo')],
  ['document_number', 'DNI', h => /\bdni\b/.test(h)],
  ['paternal_surname', 'Apellido paterno', h => h.includes('paterno')],
  ['maternal_surname', 'Apellido materno', h => h.includes('materno')],
  ['first_names', 'Nombres', h => h.startsWith('nombre')],
  ['phone', 'Celular', h => /celular|telefono/.test(h)],
  ['address', 'Dirección', h => h.includes('direccion')],
  ['courses', '¿Qué cursos pagarás?', h => h.includes('curso')],
  ['bank', '¿En qué banco pagarás?', h => h.includes('banco')]
]

// Hojas de cálculo puede guardar el DNI como número y perder sus ceros iniciales
const documentOf = v => (typeof v === 'number' ? String(v).padStart(8, '0') : clean(v).replace(/[^0-9A-Za-z]/g, '').toUpperCase())
const phoneOf = v => clean(v).replace(/\D/g, '').replace(/^51(9\d{8})$/, '$1')
const optional = v => (/^[-–—.\s]*$/.test(clean(v)) ? null : clean(v))

/* `rows`: la hoja como matriz, con los títulos en la primera fila */
export function parseResponses(rows) {
  const headers = (rows[0] ?? []).map(h => plain(h).replace(/^\d+[.)]\s*/, ''))
  const at = {}
  headers.forEach((h, i) => {
    const col = COLUMNS.find(([, , is]) => is(h))
    if (col && !(col[0] in at)) at[col[0]] = i
  })
  const missing = COLUMNS.filter(([key]) => !(key in at)).map(([, title]) => title)
  if (missing.length) throw new Error(`Ese Excel no tiene ${missing.length === 1 ? 'la columna' : 'las columnas'}: ${missing.join(', ')}. Descárgalo desde la hoja de respuestas del formulario.`)

  return rows.slice(1).filter(r => clean(r[at.email]) || clean(r[at.code])).map(r => ({
    email: plain(r[at.email]), code: clean(r[at.code]).replace(/\s/g, '').toUpperCase(),
    document_number: documentOf(r[at.document_number]), first_names: optional(r[at.first_names]),
    paternal_surname: optional(r[at.paternal_surname]), maternal_surname: optional(r[at.maternal_surname]),
    phone: phoneOf(r[at.phone]), address: optional(r[at.address]),
    bank: ['BCP', 'Scotiabank'].find(b => plain(b) === plain(r[at.bank])) ?? null,
    courses: plain(r[at.courses]), hasFile: Boolean(clean(r[at.file]))
  }))
}

const nameOf = r => clean(`${r.first_names ?? ''} ${r.paternal_surname ?? ''}`) || r.email || r.code

function dataProblems(r) {
  return [
    !/^(\d{8}|[0-9A-Z]{9,12})$/.test(r.document_number) && 'DNI',
    !r.first_names && 'nombres', !r.paternal_surname && 'apellido paterno', !r.address && 'dirección',
    !/^9\d{8}$/.test(r.phone) && 'celular', !r.bank && 'banco'
  ].filter(Boolean)
}

/* Qué hacer con cada respuesta. `list`: una fila por alumno y curso (getPaymentList).
   ready: filas por confirmar, con el correo del alumno. review: lo que decide el administrador, con el motivo.
   dataOf: student_id → sus datos; si envió dos veces, valen los últimos. */
export function matchResponses(responses, list) {
  const byEmail = new Map(list.map(r => [plain(r.email), r.student_id]))
  const byCode = new Map(list.map(r => [String(r.student_code ?? '').toUpperCase(), r.student_id]))
  const courses = [...new Map(list.map(r => [r.course_code, r])).values()]
  const marks = (text, r) => text.includes(r.course_code.toLowerCase())
  const ready = new Map()
  const review = []
  const dataOf = new Map()

  for (const res of responses) {
    const own = byEmail.get(res.email)
    const id = own ?? byCode.get(res.code)
    if (!id) { review.push({ who: nameOf(res), why: `no está en ninguna lista (${res.code || 'sin código'}, ${res.email || 'sin correo'})` }); continue }
    const mine = list.filter(r => r.student_id === id)
    // Con otro correo no es seguro que sea el alumno: no reemplaza lo que envió con el suyo
    if (own || !dataOf.get(id)?.isOwn) dataOf.set(id, { ...res, isOwn: Boolean(own) })
    const chosen = mine.filter(r => marks(res.courses, r))
    const others = courses.filter(c => marks(res.courses, c) && !mine.some(r => r.course_code === c.course_code))
    const who = mine[0].student_name
    for (const c of others) review.push({ who, student: true, why: `marcó ${prettyCourseName(c.course_name)}, pero no está en ese curso` })
    if (!chosen.length && !others.length) review.push({ who, student: true, why: 'no marcó ninguno de sus cursos' })
    for (const r of chosen.filter(x => x.answer === 'sin_confirmar')) {
      const course = prettyCourseName(r.course_name)
      if (!res.hasFile) review.push({ who, student: true, why: `${course}: no adjuntó su consentimiento` })
      else if (!own) review.push({ who, student: true, key: `${id}|${r.course_id}`, why: `${course}: usó otro correo (${res.email || 'sin correo'}). Si es quien dice, márcalo abajo` })
      else ready.set(`${id}|${r.course_id}`, r)
    }
  }
  const badData = [...dataOf].map(([id, d]) => ({ who: list.find(r => r.student_id === id).student_name, fields: dataProblems(d) })).filter(x => x.fields.length)
  return { ready: [...ready.values()], review: review.filter(x => !x.key || !ready.has(x.key)), badData, dataOf }
}

/* Filas para el Excel de la orden de pago: curso y monto de SICHA, y los datos del formulario */
export function withFormData(rows, dataOf) {
  return rows.map(r => {
    const { document_number, first_names, paternal_surname, maternal_surname, phone, address, bank } = dataOf.get(r.student_id) ?? {}
    return { ...r, document_number, first_names, paternal_surname, maternal_surname, phone, address, bank }
  }).sort((a, b) => a.course_name.localeCompare(b.course_name, 'es')
    || (a.paternal_surname ?? a.student_name).localeCompare(b.paternal_surname ?? b.student_name, 'es')
    || (a.maternal_surname ?? '').localeCompare(b.maternal_surname ?? '', 'es'))
}

// Sin Web Worker: la política de seguridad de la página no los permite
export async function readResponses(file) {
  const { readSheet } = await import('read-excel-file/universal-single-thread')
  let rows
  try { rows = await readSheet(file) } catch { throw new Error('No se pudo leer el archivo. Tiene que ser un Excel (.xlsx) descargado de la hoja de respuestas.') }
  return parseResponses(rows)
}
