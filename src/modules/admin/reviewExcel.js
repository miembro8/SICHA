import { insertElementMarkupAccordingToOrderOfSiblings as insertInOrder, sanitizeAttributeValue } from 'write-excel-file/utility'
import { prettyCourseName } from '../../shared/courseName'
import { prettyPersonName } from '../../shared/personName'
import { clean, plain, readRows } from './formResponses'

/* El Excel que revisa quien genera las órdenes de pago: una fila por alumno que envió el formulario, con los datos de
   SICHA y los del formulario juntos, y dos columnas para que marque si está bien. Después se sube el mismo archivo. */
const OK_COLUMN = '¿Todo bien?'
const NOTE_COLUMN = 'Observación'
const COLUMNS = [
  ['Código', 12, s => s.student_code],
  ['Nombres', 22, s => prettyPersonName(s.first_names)],
  ['Paterno', 15, s => prettyPersonName(s.paternal_surname)],
  ['Materno', 15, s => prettyPersonName(s.maternal_surname)],
  ['Cursos', 32, s => s.courses.map(c => prettyCourseName(c.course_name)).join('\n')],
  ['DNI', 12, (s, d) => d.document_number],
  ['Dirección', 30, (s, d) => d.address],
  ['Celular', 12, (s, d) => d.phone],
  ['Banco', 12, (s, d) => d.bank],
  ['Consentimiento', 16, (s, d) => (d.fileUrl ? 'Abrir' : 'Sin archivo')],
  [OK_COLUMN, 13, () => null],
  [NOTE_COLUMN, 36, () => null]
]
// Posición de la primera columna del formulario, de «Consentimiento» y de «¿Todo bien?», con sus letras en Excel
const FORM = 5, LINK = 9, MARK = 10
const letter = i => String.fromCharCode(65 + i)
// Verde: lo pone SICHA. Azul: viene del formulario. Amarillo: lo llena quien revisa
const colorOf = (i, header) => (i >= MARK ? (header ? '#FFE08A' : '#FFF7D6') : i >= FORM ? (header ? '#BFDBFE' : '#EFF6FF') : header ? '#E2EFDA' : undefined)
const border = { borderStyle: 'thin', borderColor: '#A6A6A6' }
const SHEET = 'xl/worksheets/sheet{id}.xml'
const LINK_TYPE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink'

/* Lo que la librería no trae: la lista «Sí / No» y los enlaces a cada consentimiento */
const reviewFeature = urls => ({
  files: {
    transform: {
      [SHEET]: {
        transform: xml => {
          const last = urls.length + 1
          const list = `<dataValidations count="1"><dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Sí o No" error="Elige Sí o No de la lista." sqref="${letter(MARK)}2:${letter(MARK)}${last}"><formula1>"Sí,No"</formula1></dataValidation></dataValidations>`
          const links = urls.map((u, i) => (u ? `<hyperlink ref="${letter(LINK)}${i + 2}" r:id="rId-consentimiento-${i}"/>` : '')).join('')
          let out = insertInOrder(xml, SHEET, 'worksheet', list)
          if (!links) return out
          if (!/<worksheet[^>]*xmlns:r=/.test(out)) out = out.replace('<worksheet', '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"')
          return insertInOrder(out, SHEET, 'worksheet', `<hyperlinks>${links}</hyperlinks>`)
        }
      },
      'xl/worksheets/_rels/sheet{id}.xml.rels': {
        insert: () => urls.map((u, i) => (u
          ? `<Relationship Id="rId-consentimiento-${i}" Type="${LINK_TYPE}" Target="${sanitizeAttributeValue(u)}" TargetMode="External"/>` : '')).join('')
      }
    }
  }
})

/* `students`: los que pasan a revisión, con sus cursos; `dataOf`: student_id → su respuesta. Argumentos de writeExcelFile */
export function reviewWorkbook(students, dataOf) {
  const cell = (value, i, header) => ({
    value: value || null, type: value ? String : undefined, wrap: true, alignVertical: 'center', ...border,
    ...(colorOf(i, header) && { backgroundColor: colorOf(i, header) }),
    ...(header && { fontWeight: 'bold' }),
    ...(i === MARK && { align: 'center' }),
    ...(!header && i === LINK && value === 'Abrir' && { textColor: '#0563C1', textDecoration: { underline: true } })
  })
  const data = [
    COLUMNS.map(([title], i) => cell(title, i, true)),
    ...students.map(s => COLUMNS.map(([, , get], i) => cell(get(s, dataOf.get(s.student_id)), i)))
  ]
  const urls = students.map(s => dataOf.get(s.student_id).fileUrl)
  return [data, { sheet: 'Revisión', columns: COLUMNS.map(([, width]) => ({ width })), orientation: 'landscape', stickyRowsCount: 1 }, { features: [reviewFeature(urls)] }]
}

const YES = ['si', 's', 'x', 'ok', 'true', 'verdadero', '✓', '✔', '1']
const NO = ['no', 'n', 'false', 'falso', '0']
/* También sirve otro Excel que tenga el código y una columna «¿Todo bien?», con Sí/No o casillas de Google */
export async function readReview(file) {
  const rows = await readRows(file, ', el mismo que descargaste para revisar')
  const headers = (rows[0] ?? []).map(plain)
  const code = headers.findIndex(h => h.includes('codigo')), mark = headers.findIndex(h => h.includes('todo bien')), note = headers.findIndex(h => h.includes('observacion'))
  if (code < 0 || mark < 0) throw new Error(`Ese Excel no tiene ${code < 0 ? 'la columna «Código»' : `la columna «${OK_COLUMN}»`}. Sube el mismo que descargaste para la señorita.`)
  return rows.slice(1).filter(r => clean(r[code])).map(r => {
    const m = plain(r[mark])
    return { code: clean(r[code]).replace(/\s/g, '').toUpperCase(), ok: YES.includes(m) ? true : NO.includes(m) ? false : null, mark: clean(r[mark]), note: note < 0 ? '' : clean(r[note]) }
  })
}

/* Cada alumno con datos guardados, en un solo grupo. `stored`: student_id → sus datos y la observación que ya tenía.
   kept: ya revisado antes y no viene en este Excel (el de los observados) */
export function matchReview(review, students, stored) {
  const byCode = new Map()
  for (const r of review) byCode.set(r.code, [...(byCode.get(r.code) ?? []), r])
  const confirmed = [], rejected = [], kept = []
  const sent = students.filter(s => stored.has(s.student_id))
  for (const s of sent) {
    const mine = byCode.get(String(s.student_code ?? '').toUpperCase())
    if (!mine && (s.approved || stored.get(s.student_id).note)) kept.push({ s })
    else if (!mine) rejected.push({ s, why: 'no está en el Excel revisado' })
    else if (new Set(mine.map(m => m.ok)).size > 1) rejected.push({ s, why: 'aparece dos veces, con marcas distintas' })
    else if (mine[0].ok) confirmed.push({ s })
    else rejected.push({ s, why: mine[0].note || (mine[0].ok === false ? 'marcado con «No», sin motivo' : mine[0].mark ? `dice «${mine[0].mark}» en lugar de Sí o No` : 'sin marcar') })
  }
  const known = new Set(sent.map(s => String(s.student_code ?? '').toUpperCase()))
  return { confirmed, rejected, kept, unknown: [...byCode.keys()].filter(c => !known.has(c)) }
}
