/* Respuestas del formulario de Google (Excel de la hoja de cálculo) cruzadas con la lista de SICHA.
   Todo pasa en el navegador del administrador: estos datos personales no se envían ni se guardan en SICHA. */

export const plain = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
export const clean = t => String(t ?? '').replace(/\s+/g, ' ').trim()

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
    fileUrl: clean(r[at.file]).match(/https:\/\/[^\s,]+/)?.[0] ?? null
  }))
}

const words = t => plain(t).split(/[^a-z0-9]+/).filter(w => w.length > 1)
/* El nombre escrito es el de la cuenta si coinciden el apellido paterno y al menos un nombre */
function isSameName(r, studentName) {
  const known = new Set(words(studentName))
  const paternal = words(r.paternal_surname), first = words(r.first_names)
  return paternal.every(w => known.has(w)) && (first.length === 0 || first.some(w => known.has(w)))
}

const nameOf = r => clean(`${r.first_names ?? ''} ${r.paternal_surname ?? ''}`) || r.email || r.code

function dataProblems(r) {
  return [
    !/^(\d{8}|[0-9A-Z]{9,12})$/.test(r.document_number) && 'DNI',
    !r.first_names && 'nombres', !r.paternal_surname && 'apellido paterno', !r.address && 'dirección',
    !/^9\d{8}$/.test(r.phone) && 'celular', !r.bank && 'banco'
  ].filter(Boolean)
}

/* Cada respuesta con su alumno. `list`: una fila por alumno y curso (getPaymentList); los cursos los pone SICHA.
   dataOf: student_id → su respuesta; si envió dos veces, vale la última. unknown: las que no son de nadie que siga.
   odd: student_id → por qué hay que mirarla. El correo lo verifica Google: lo que se compara es lo escrito con esa cuenta.
   El DNI solo se puede comparar entre respuestas, porque SICHA no lo tiene. */
export function matchResponses(responses, list) {
  const active = list.filter(r => ['sin_confirmar', 'sigue'].includes(r.answer))
  const byEmail = new Map(active.map(r => [plain(r.email), r.student_id]))
  const byCode = new Map(active.map(r => [String(r.student_code ?? '').toUpperCase(), r.student_id]))
  const unknown = []
  const dataOf = new Map()
  for (const res of responses) {
    const own = byEmail.get(res.email)
    const id = own ?? byCode.get(res.code)
    if (!id) unknown.push({ who: nameOf(res), detail: `${res.code || 'sin código'}, ${res.email || 'sin correo'}` })
    // Con otro correo no es seguro que sea el alumno: no reemplaza lo que envió con el suyo
    else if (own || !dataOf.get(id)?.isOwn) dataOf.set(id, { ...res, isOwn: Boolean(own) })
  }
  const badData = [...dataOf].map(([id, d]) => ({ who: active.find(r => r.student_id === id).student_name, fields: dataProblems(d) })).filter(x => x.fields.length)
  const byId = new Map(active.map(r => [r.student_id, r]))
  const sameDocument = new Map()
  for (const [id, d] of dataOf) if (d.document_number) sameDocument.set(d.document_number, [...(sameDocument.get(d.document_number) ?? []), id])
  const odd = new Map()
  for (const [id, d] of dataOf) {
    const s = byId.get(id)
    const twins = (sameDocument.get(d.document_number) ?? []).filter(x => x !== id).map(x => byId.get(x).student_name)
    const reasons = [
      !d.isOwn && { title: 'Respondió con otro correo', detail: `Escribió el código ${d.code}, que en SICHA es de ${s.email}, pero respondió desde ${d.email || 'un correo que no se ve'}.` },
      d.isOwn && d.code !== String(s.student_code ?? '').toUpperCase() && { title: 'El código no es de esa cuenta', detail: `${s.email} es ${s.student_code} en SICHA, pero escribió ${d.code || 'nada'}.` },
      !isSameName(d, s.student_name) && { title: 'El nombre no coincide', detail: `Escribió «${nameOf(d)}».` },
      twins.length > 0 && { title: 'El DNI se repite', detail: `${d.document_number} también está en la respuesta de ${twins.join(' y ')}.` }
    ].filter(Boolean)
    if (reasons.length) odd.set(id, reasons)
  }
  return { dataOf, unknown, badData, odd }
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
export async function readRows(file, from) {
  const { readSheet } = await import('read-excel-file/universal-single-thread')
  try { return await readSheet(file) } catch { throw new Error(`No se pudo leer el archivo. Tiene que ser un Excel (.xlsx)${from}.`) }
}
export const readResponses = async file => parseResponses(await readRows(file, ' descargado de la hoja de respuestas'))
