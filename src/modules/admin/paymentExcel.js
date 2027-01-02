import { prettyCourseName } from '../../shared/courseName'

/* Formato que pide la facultad para generar las órdenes de pago. BANCO: el que eligió el alumno. */
const COLUMNS = [
  ['BOL_FAC', 9, () => 2, '0'],                    // en el formato de la facultad vale 2 en todas las filas
  ['DNI', 13, r => r.document_number],
  ['NOMBRES', 26, r => r.first_names],
  ['PATERNO', 16, r => r.paternal_surname],
  ['MATERNO', 16, r => r.maternal_surname],
  ['DIRECCION', 38, r => r.address],
  ['CELULAR', 12, r => r.phone],
  ['CORREO', 30, r => r.email],
  ['DESCRIPCION o CURSO', 34, r => prettyCourseName(r.course_name)],
  ['BANCO', 13, r => r.bank],
  ['ESCUELA PROFESIONAL', 25, r => r.school],
  ['MONTO', 12, r => (r.amount == null ? null : Number(r.amount))]
]
const border = { borderStyle: 'thin', borderColor: '#000000' }

// Excel no acepta estos signos ni más de 31 letras en el nombre de una hoja, ni dos hojas iguales
function sheetNames(names) {
  const used = new Set()
  return names.map(n => {
    const base = n.replace(/[\\/?*[\]:]/g, ' ').trim()
    let name = base.slice(0, 31), i = 2
    while (used.has(name.toLowerCase())) { const tail = ` ${i++}`; name = base.slice(0, 31 - tail.length) + tail }
    used.add(name.toLowerCase())
    return name
  })
}

function sheetData(rows) {
  const line = r => COLUMNS.map(([, , get, format = '#,##0.00']) => {
    const value = get(r)
    if (value == null || value === '') return { value: null, ...border }
    // Como texto, para no perder el cero inicial del DNI
    return typeof value === 'number' ? { value, type: Number, format, ...border } : { value: String(value), type: String, ...border }
  })
  return [
    [null],                                         // el formato empieza en la segunda fila
    COLUMNS.map(([value]) => ({ value, type: String, fontWeight: 'bold', align: 'center', alignVertical: 'center', wrap: true, backgroundColor: '#D9D9D9', ...border })),
    ...rows.map(line)
  ]
}

/* Hoja «Todos» y una por curso; con un solo curso, solo la suya. `rows`: alumnos que siguen */
export function paymentSheets(rows) {
  const courses = [...new Map(rows.map(r => [r.course_id, r])).values()]
  const groups = courses.map(c => ({ name: prettyCourseName(c.course_name), rows: rows.filter(r => r.course_id === c.course_id) }))
  if (groups.length !== 1) groups.unshift({ name: 'Todos', rows })
  const names = sheetNames(groups.map(g => g.name))
  return groups.map((g, i) => ({
    sheet: names[i], data: sheetData(g.rows),
    columns: COLUMNS.map(([, width]) => ({ width })), orientation: 'landscape', stickyRowsCount: 2
  }))
}
