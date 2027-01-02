/* Respuestas del formulario de Google (Excel de la hoja de cálculo) cruzadas con la lista de SICHA.
   Todo pasa en el navegador del administrador: el nombre, el código y los cursos los pone SICHA. */

export const plain = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const clean = t => String(t ?? '').replace(/\s+/g, ' ').trim()

// Columnas por su título, con o sin número delante. El orden importa: «Dirección de correo electrónico» es el correo
const COLUMNS = [
  ['file', 'Consentimiento de pago firmado', h => h.includes('consentimiento')],
  ['email', 'Correo', h => /correo|e-?mail/.test(h)],
  ['document_number', 'DNI', h => /\bdni\b/.test(h)],
  ['phone', 'Celular', h => /celular|telefono/.test(h)],
  ['address', 'Dirección', h => h.includes('direccion')],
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

  return rows.slice(1).filter(r => clean(r[at.email])).map(r => ({
    email: plain(r[at.email]), document_number: documentOf(r[at.document_number]),
    phone: phoneOf(r[at.phone]), address: optional(r[at.address]),
    bank: ['BCP', 'Scotiabank'].find(b => plain(b) === plain(r[at.bank])) ?? null,
    fileUrl: clean(r[at.file]).match(/https:\/\/[^\s,]+/)?.[0] ?? null
  }))
}

function dataProblems(r) {
  return [
    !/^(\d{8}|[0-9A-Z]{9,12})$/.test(r.document_number) && 'DNI',
    !r.address && 'dirección',
    !/^9\d{8}$/.test(r.phone) && 'celular', !r.bank && 'banco'
  ].filter(Boolean)
}

/* Cada respuesta con su alumno, por el correo UNI que verifica Google. `list`: una fila por alumno y curso (getPaymentList).
   dataOf: student_id → su respuesta; si envió dos veces, vale la última. unknown: correos que no son de nadie que siga.
   odd: student_id → qué parece mal escrito. Solo es una ayuda: lo decide quien compara con el documento firmado. */
export function matchResponses(responses, list) {
  const byEmail = new Map(list.filter(r => ['sin_confirmar', 'sigue'].includes(r.answer)).map(r => [plain(r.email), r.student_id]))
  const unknown = [], dataOf = new Map()
  for (const res of responses) {
    const id = byEmail.get(res.email)
    if (id) dataOf.set(id, res)
    else unknown.push(res.email)
  }
  return { dataOf, unknown, odd: oddData(dataOf) }
}

/* student_id → qué parece mal escrito */
export function oddData(dataOf) {
  const times = new Map()
  for (const d of dataOf.values()) times.set(d.document_number, (times.get(d.document_number) ?? 0) + 1)
  const odd = new Map()
  for (const [id, d] of dataOf) {
    const bad = dataProblems(d)
    const reasons = [bad.length > 0 && `revisar ${new Intl.ListFormat('es').format(bad)}`, d.document_number && times.get(d.document_number) > 1 && 'su DNI se repite en otra respuesta'].filter(Boolean)
    if (reasons.length) odd.set(id, reasons.join(' y '))
  }
  return odd
}

/* Lo que se guarda en SICHA. El alumno ve todo menos el enlace de su consentimiento */
export const orderRows = (students, dataOf) => students.map(s => {
  const { document_number, address, phone, bank, fileUrl } = dataOf.get(s.student_id)
  return { student_id: s.student_id, document_number, address, phone, bank, consent_url: fileUrl }
})

/* Filas para el Excel de la orden de pago: nombre, curso y monto de SICHA, y los demás datos del formulario */
export function withFormData(rows, dataOf) {
  return rows.map(r => {
    const { document_number, phone, address, bank } = dataOf.get(r.student_id) ?? {}
    return { ...r, document_number, phone, address, bank }
  }).sort((a, b) => a.course_name.localeCompare(b.course_name, 'es')
    || a.paternal_surname.localeCompare(b.paternal_surname, 'es')
    || a.maternal_surname.localeCompare(b.maternal_surname, 'es'))
}

// Sin Web Worker: la política de seguridad de la página no los permite
export async function readRows(file, from) {
  const { readSheet } = await import('read-excel-file/universal-single-thread')
  try { return await readSheet(file) } catch { throw new Error(`No se pudo leer el archivo. Tiene que ser un Excel (.xlsx)${from}.`) }
}
export const readResponses = async file => parseResponses(await readRows(file, ' descargado de la hoja de respuestas'))
