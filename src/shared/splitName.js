/* SICHA guarda el nombre completo seguido («NOMBRES PATERNO MATERNO») y la orden de pago lo pide en tres columnas.
   El correo UNI trae el apellido paterno (nombre.paterno.inicial@uni.pe): sirve para saber dónde empieza. */
const PARTICLES = ['de', 'del', 'la', 'las', 'los', 'san', 'santa', 'da', 'di', 'von', 'van', 'y']
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')

export function splitName(fullName, email = '') {
  const words = String(fullName ?? '').trim().split(/\s+/)
  // Las partículas van con la palabra que sigue: «DE LA CRUZ» es un solo apellido
  const units = []
  let start = 0
  words.forEach((w, i) => {
    if (i > 0 && i < words.length - 1 && PARTICLES.includes(plain(w))) return
    units.push(words.slice(start, i + 1).join(' ')); start = i + 1
  })
  const [, surname = '', initial = ''] = email.split('@')[0].split('.').map(plain)
  const isPaternal = i => {
    return surname.length > 1 && [units[i], units[i].split(' ').at(-1), units[i] + (units[i + 1] ?? '')].some(x => plain(x) === surname)
  }
  let at = -1
  for (let i = units.length - 1; i > 0; i--) if (isPaternal(i) && (i < units.length - 1 || !initial)) { at = i; break }
  const isKnown = at > 0
  if (!isKnown) at = Math.max(1, units.length - 2)     // correos antiguos, sin puntos: los dos últimos son los apellidos
  // «vera tudela» junto en el correo: el paterno son dos palabras
  const isCompound = isKnown && plain(units[at]) !== surname && plain(units[at].split(' ').at(-1)) !== surname
  const end = at + (isCompound ? 2 : 1)
  return { first_names: units.slice(0, at).join(' '), paternal_surname: units.slice(at, end).join(' '), maternal_surname: units.slice(end).join(' ') }
}
