// Lógica del bot, separada para poder probarla sin Telegram.

export type Deps = {
  // deno-lint-ignore no-explicit-any
  db: any
  // deno-lint-ignore no-explicit-any
  tg: (method: string, body: unknown) => Promise<any>
}

export const WEB_URL = 'https://sicha-dkv.pages.dev'
const TZ = 'America/Lima'

export const COMMANDS = [
  { command: 'start', description: 'Saludo y menú principal' },
  { command: 'verano', description: 'Demanda de cursos del sondeo de verano' },
  { command: 'precios', description: 'Precio estimado de los cursos de verano' },
  { command: 'cierre', description: '¿Hasta cuándo está abierto el sondeo?' },
  { command: 'avisos', description: 'En qué va el verano y últimos anuncios' },
  { command: 'ayuda', description: 'Reglas de verano, matrícula, exámenes y trámites' },
  { command: 'web', description: 'Abrir SICHA en el navegador' },
  { command: 'silenciar', description: 'Dejar de recibir avisos automáticos' },
  { command: 'activar', description: 'Volver a recibir avisos automáticos' },
  { command: 'desconectar', description: 'Separar este chat de tu cuenta de SICHA' },
]

import { TOPICS } from './faq.ts'

const MENU = {
  inline_keyboard: [
    [{ text: '☀️ Demanda verano', callback_data: 'verano' }, { text: '💰 Precios', callback_data: 'precios' }],
    [{ text: '⏰ Fechas límite', callback_data: 'cierre' }, { text: '📢 Avisos', callback_data: 'avisos' }],
    [{ text: '🎓 Reglas de los cursos de verano', callback_data: 'faq:verano' }],
    [{ text: '❓ Más preguntas frecuentes', callback_data: 'ayuda' }],
    [{ text: '🌐 Abrir SICHA', url: WEB_URL }],
  ],
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function fecha(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  })
}

export function falta(iso: string, now: Date): string {
  const ms = new Date(iso).getTime() - now.getTime()
  if (ms <= 0) return 'ya cerró'
  const h = Math.floor(ms / 3_600_000)
  const d = Math.floor(h / 24)
  if (d >= 1) return `faltan ${d} día${d === 1 ? '' : 's'} y ${h % 24} h`
  const m = Math.floor((ms % 3_600_000) / 60_000)
  return `faltan ${h} h ${m} min`
}

// deno-lint-ignore no-explicit-any
type Fila = Record<string, any>

// Igual que en la web: solo cuenta el periodo activo (hay uno como máximo)
async function periodoActivo(db: Deps['db']): Promise<Fila | null> {
  const { data, error } = await db
    .from('academic_periods')
    .select('id, name, type, state, survey_closes_at, confirmation_closes_at, change_closes_at, payment_closes_at, payment_decisions_closed_at, payment_form_opened_at, payment_corrections_close_at, payment_corrections_closed_at, payment_closed_at, enrollment_url')
    .eq('is_active', true)
    .limit(1)
  if (error) throw error
  return data?.[0] ?? null
}

// Durante la pausa nada cierra por fecha: si una venció, el admin fija otra al reanudar
async function enMantenimiento(db: Deps['db']): Promise<boolean> {
  const { data } = await db.from('maintenance').select('is_on').maybeSingle()
  return data?.is_on === true
}
const AVISO_MANTENIMIENTO = '<b>🛠 SICHA está en mantenimiento.</b> Por ahora no se puede entrar ni hacer cambios; te aviso cuando vuelva.\n\n'

const SIN_VERANO = 'No hay un ciclo de verano activo por ahora. 🐾\n\n' +
  'Cuando se abra el sondeo, aquí verás la demanda, los precios estimados y las fechas límite. Mientras tanto, mira las reglas de los cursos de verano.'
const BOTON_REGLAS = { inline_keyboard: [[{ text: '🎓 Reglas de los cursos de verano', callback_data: 'faq:verano' }]] }

const ETAPA_VERANO: Record<string, string> = {
  configuracion: 'En preparación',
  sondeo_abierto: 'Sondeo 1 abierto',
  cursos_en_evaluacion: 'Cursos en evaluación',
  confirmacion_final: 'Sondeo 2 abierto',
  sondeo_2_cerrado: 'Sondeo 2 cerrado',
  cursos_confirmados: 'Cursos confirmados',
  confirmacion_pago: 'Confirmación final y orden de pago',
  horarios_en_elaboracion: 'Horarios en elaboración',
  horario_publicado: 'Horario guía publicado',
  cerrado: 'Ciclo de verano cerrado',
}
// Después de la decisión final ya no se muestra demanda, solo los cursos que se abren
const DECIDIDO = ['cursos_confirmados', 'confirmacion_pago', 'horarios_en_elaboracion', 'horario_publicado', 'cerrado']

const ESCUELAS: Record<string, string> = { EPIES: 'Estadística', EPIEC: 'Economía' }
const URL_MATRICULA = 'https://matricula-alumno.uni.edu.pe/login'
const MAX_LISTA = 3300 // Telegram corta en 4096 caracteres

// Nombre legible: "ÁLGEBRA LINEAL II" → "Álgebra Lineal II" (como src/shared/courseName.js)
const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'o', 'u', 'en', 'para', 'por', 'a', 'al', 'con'])
const ROMANO = /^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/i
export function nombreCurso(name: unknown): string {
  return String(name ?? '').toLowerCase().split(/\s+/).map((w, i) => {
    if (ROMANO.test(w)) return w.toUpperCase()
    if (i > 0 && MINUSCULAS.has(w)) return w
    return w.charAt(0).toUpperCase() + w.slice(1)
  }).join(' ')
}

export const soles = (n: unknown) => `S/ ${Number(n).toFixed(2)}`

function lineaDemanda(r: Fila, sondeo1: boolean): string {
  const total = Number(r.interested), min = Number(r.min_interested)
  let t = `${total >= min ? '🟢' : '⚪'} <b>${esc(nombreCurso(r.course_name))}</b> <i>${esc(r.course_code)}</i>\n` +
    `<b>${total}</b> alumno${total === 1 ? '' : 's'} · mínimo ${min}`
  // Solo se marca en el sondeo 1
  if (sondeo1) t += `\n${Number(r.sure)} sí o sí, ${Number(r.optional)} opcional`
  if (r.has_letter) t += '\nSe abre con carta'
  if (r.course_status === 'confirmado' && r.price_per_student != null) {
    t += `\nPrecio estimado: ${soles(r.price_per_student)}`
  }
  return t
}

// Une los bloques que entran en un mensaje y dice cuántos quedaron fuera
function unir(bloques: string[], sep: string, libre: number): { texto: string; fuera: number } {
  let texto = '', n = 0
  for (const b of bloques) {
    if (texto.length + b.length + sep.length > libre) break
    texto += (n ? sep : '') + b
    n++
  }
  return { texto, fuera: bloques.length - n }
}

async function cursosDeEscuela(db: Deps['db'], escuela: string): Promise<Set<string>> {
  const { data, error } = await db.from('v_plan_courses').select('course_id').eq('school_code', escuela)
  if (error) throw error
  return new Set((data ?? []).map((r: Fila) => r.course_id))
}

export async function textoVerano(db: Deps['db'], escuela = '', now = new Date()): Promise<string> {
  const p = await periodoActivo(db)
  if (p?.type !== 'verano') return SIN_VERANO
  const cabeza = `<b>☀️ ${esc(p.name)}</b>${ESCUELAS[escuela] ? ` · ${ESCUELAS[escuela]}` : ''}\n${ETAPA_VERANO[p.state] ?? ''}\n\n`
  if (p.state === 'configuracion') return cabeza + 'El sondeo todavía no se abre. Vuelve pronto. 🐾'

  const { data, error } = await db
    .from('v_summer_demand')
    .select('course_id, course_code, course_name, interested, sure, optional, min_interested, course_status, price_per_student, has_letter')
    .eq('period_id', p.id)
    .order('interested', { ascending: false })
    .order('course_code')
  if (error) throw error
  let filas: Fila[] = data ?? []
  if (ESCUELAS[escuela]) {
    const propios = await cursosDeEscuela(db, escuela)
    filas = filas.filter((r) => propios.has(r.course_id))
  }
  const abiertos = filas.filter((r) => r.course_status === 'confirmado')
  const hora = now.toLocaleTimeString('es-PE', { timeZone: TZ, hour: 'numeric', minute: '2-digit' })
  const pie = `\n\n<i>Actualizado a las ${esc(hora)}</i>`

  if (DECIDIDO.includes(p.state)) {
    if (!abiertos.length) return cabeza + 'No hay cursos confirmados.' + pie
    const { texto, fuera } = unir(abiertos.map((r) => `✅ <b>${esc(nombreCurso(r.course_name))}</b> <i>${esc(r.course_code)}</i>`), '\n', MAX_LISTA)
    let t = `${cabeza}<b>Cursos que se abren</b>\n${texto}`
    if (fuera) t += `\n… y ${fuera} más en la web.`
    if (p.state === 'horario_publicado') {
      t += `\n\nEl horario guía está en ${WEB_URL}\nLa matrícula oficial se hace en ${esc(p.enrollment_url || URL_MATRICULA)}`
    }
    return t + pie
  }

  const visibles = filas.filter((r) => r.course_status !== 'descartado' && (Number(r.interested) > 0 || r.course_status === 'confirmado'))
  if (!visibles.length) return cabeza + 'Aún nadie ha elegido cursos en el sondeo.' + pie
  const llegan = visibles.filter((r) => Number(r.interested) >= Number(r.min_interested)).length
  let t = cabeza + `${llegan} de ${visibles.length} cursos elegidos ${llegan === 1 ? 'alcanza' : 'alcanzan'} el mínimo.\n\n`
  const sondeo2 = ['confirmacion_final', 'sondeo_2_cerrado'].includes(p.state)
  const conDecision = sondeo2 && abiertos.length > 0
  const pendientes = visibles.filter((r) => r.course_status !== 'confirmado')
  const bloques = conDecision
    ? [
      ...abiertos.map((r, i) => (i ? '' : '<b>Cursos abiertos</b>\n\n') + lineaDemanda(r, false)),
      ...pendientes.map((r, i) => (i ? '' : '<b>Todavía no se abren</b>\n\n') + lineaDemanda(r, false)),
    ]
    : visibles.map((r) => lineaDemanda(r, !sondeo2))
  const { texto, fuera } = unir(bloques, '\n\n', MAX_LISTA)
  t += texto
  if (fuera) t += `\n\n… y ${fuera} más en la web.`
  return t + '\n\n🟢 llegó al mínimo · ⚪ todavía no\nLlegar al mínimo no asegura la apertura: también hace falta un docente.' +
    (visibles.some((r) => r.course_status === 'confirmado' && r.price_per_student != null) ? '\nEl precio es un estimado de SICHA, no el monto oficial.' : '') + pie
}

// Mismo precio que muestra la web (v_summer_demand): se divide entre todos los alumnos del curso
export async function textoPrecios(db: Deps['db'], now = new Date()): Promise<string> {
  const p = await periodoActivo(db)
  if (p?.type !== 'verano') return SIN_VERANO
  const cabeza = `<b>💰 ${esc(p.name)}: precios estimados</b>\n\n`
  if (p.state === 'configuracion') return cabeza + 'Todavía no hay precios: el sondeo no se ha abierto.'
  const { data, error } = await db
    .from('v_summer_demand')
    .select('course_code, course_name, interested, weekly_hours, price_per_student')
    .eq('period_id', p.id)
    .eq('course_status', 'confirmado')
    .order('course_name')
  if (error) throw error
  if (!data?.length) return cabeza + 'Todavía no hay cursos abiertos. El precio aparece cuando se abre un curso y se conoce el costo de la hora.'
  const { texto, fuera } = unir(data.map((r: Fila) => {
    const n = Number(r.interested)
    return `<b>${esc(nombreCurso(r.course_name))}</b> <i>${esc(r.course_code)}</i>\n` + (r.price_per_student != null
      ? `<b>${soles(r.price_per_student)}</b> por alumno · ${n} alumno${n === 1 ? '' : 's'}${r.weekly_hours != null ? ` · ${Number(r.weekly_hours)} h por semana` : ''}`
      : 'Precio: todavía no disponible')
  }), '\n\n', MAX_LISTA)
  return cabeza + texto + (fuera ? `\n\n… y ${fuera} más en la web.` : '') +
    '\n\nEs un <b>estimado de SICHA</b>, no el monto oficial, que lo aprueba la facultad. Se calcula con los alumnos que hay ahora: baja si se suman más y sube si alguno se va.' +
    `\n\n<i>Actualizado a las ${esc(now.toLocaleTimeString('es-PE', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }))}</i>`
}

function botonesVerano(escuela: string) {
  const b = (cod: string, texto: string) => ({ text: (escuela === cod ? '• ' : '') + texto, callback_data: `verano:${cod}` })
  return {
    inline_keyboard: [
      [b('EPIES', 'Estadística'), b('EPIEC', 'Economía'), b('todos', 'Todos')],
      [{ text: '🌐 Elegir mis cursos en SICHA', url: WEB_URL }],
    ],
  }
}

export async function textoCierre(db: Deps['db'], now = new Date()): Promise<string> {
  const p = await periodoActivo(db)
  if (p?.type !== 'verano') return SIN_VERANO
  const pausa = await enMantenimiento(db)
  const cabeza = `${pausa ? AVISO_MANTENIMIENTO : ''}<b>⏰ ${esc(p.name)}</b>\n`
  // El sondeo 1 cierra en menos de un minuto; el 2 sigue abierto si a un curso le falta docente, horario o precio
  const sondeo = (iso: string | null, que: string, despues: string) => iso && new Date(iso) <= now
    ? `${cabeza}${que} sigue abierto. Pronto se anunciará la nueva fecha de cierre.\n${despues.replace('Hasta entonces', 'Por ahora')}`
    : plazo(iso, que, despues)
  const plazo = (iso: string | null, que: string, despues: string) => {
    if (!iso) return `${cabeza}${que} está abierto. La fecha de cierre aún no está definida.`
    if (pausa && new Date(iso) <= now) return `${cabeza}${que} tendrá una nueva fecha de cierre cuando termine el mantenimiento.`
    if (new Date(iso) <= now) return `${cabeza}${que} cerró el ${esc(fecha(iso))}.`
    return `${cabeza}${que} cierra el <b>${esc(fecha(iso))}</b> (hora de Lima), ${falta(iso, now)}.\n${despues}`
  }
  switch (p.state) {
    case 'configuracion':
      return cabeza + 'El sondeo todavía no se abre.'
    case 'sondeo_abierto':
      return plazo(p.survey_closes_at, 'El sondeo 1', `Hasta entonces puedes cambiar tus cursos en ${WEB_URL}`)
    case 'cursos_en_evaluacion':
      return cabeza + 'El sondeo 1 ya cerró. Sigue el sondeo 2, donde podrás decidir de nuevo.'
    case 'confirmacion_final':
      return sondeo(p.confirmation_closes_at, 'El sondeo 2', `Hasta entonces puedes cambiar o quitar tus cursos en ${WEB_URL}`)
    case 'sondeo_2_cerrado':
      return cabeza + 'El sondeo 2 ya cerró. Falta la decisión final de qué cursos se abren.'
    case 'cursos_confirmados':
      return cabeza + 'Los sondeos ya cerraron y la decisión final está en /verano.' +
        (p.change_closes_at && new Date(p.change_closes_at) > now
          ? `\n\nSi tu curso no se abre, puedes cambiarlo hasta el <b>${esc(fecha(p.change_closes_at))}</b> (hora de Lima), ${falta(p.change_closes_at, now)}.`
          : '')
    case 'confirmacion_pago':
      if (p.payment_closed_at) return cabeza + 'La confirmación final ya cerró. Falta que se publique el horario guía.'
      if (p.payment_corrections_closed_at) return cabeza + 'Ya no se corrigen formularios. Se están revisando las firmas; te avisamos cuando termine.'
      if (p.payment_form_opened_at && p.payment_corrections_close_at && new Date(p.payment_closes_at) <= now) {
        return plazo(p.payment_corrections_close_at, 'El plazo para corregir el formulario', `Si te avisamos que falta o que no coincide algo, entra a ${WEB_URL}. Después sales de la lista.`)
      }
      if (p.payment_form_opened_at) return plazo(p.payment_closes_at, 'El formulario', `Hasta entonces envías tus datos y tu consentimiento de pago firmado. El enlace está en ${WEB_URL}`)
      if (p.payment_decisions_closed_at) return cabeza + 'Ya se sabe qué cursos siguen. Falta que se abra el formulario; te aviso por aquí.'
      return plazo(p.payment_closes_at, 'El plazo para confirmar o descartar tus cursos', `Hasta entonces decides en ${WEB_URL}, una sola vez.`)
    default:
      return cabeza + 'Los sondeos ya cerraron. Mira los cursos que se abren en /verano.'
  }
}

const ETAPA_REGULAR: Record<string, string> = {
  horarios_en_elaboracion: 'Horarios en elaboración: puedes pedir cambios de horario en SICHA.',
  horario_publicado: 'El horario final ya está publicado en SICHA.',
}

// Qué significa cada etapa para el alumno
const QUE_HACER: Record<string, string> = {
  configuracion: 'El sondeo todavía no se abre.',
  sondeo_abierto: `Elige tus cursos, hasta 2, y marca cada uno como «sí o sí» u «opcional» en ${WEB_URL}`,
  cursos_en_evaluacion: 'Se están buscando docentes. En el sondeo 2 podrás decidir de nuevo, con el docente, el horario y el precio que vayan saliendo.',
  confirmacion_final: `Decide de nuevo si llevas o no cada curso en ${WEB_URL}. Si no cambias nada, sigues contando en los cursos que ya elegiste.`,
  sondeo_2_cerrado: 'Falta la decisión final de qué cursos se abren.',
  cursos_confirmados: 'Ya se sabe qué cursos se abren: míralos en /verano.',
  horarios_en_elaboracion: 'Se están terminando los horarios de los cursos que se abren.',
  horario_publicado: `El horario guía está en ${WEB_URL}. Falta tu matrícula oficial: SICHA no te matricula.`,
  cerrado: 'El ciclo de verano ya cerró en SICHA.',
}

function queHacer(p: Fila): string {
  if (p.state !== 'confirmacion_pago') return QUE_HACER[p.state] ?? ''
  if (p.payment_closed_at) return 'La lista y los precios ya son definitivos. Falta que se publique el horario guía.'
  if (p.payment_corrections_closed_at) return 'Se están revisando las firmas de los formularios.'
  if (p.payment_form_opened_at) return `Envía el formulario con tus datos y tu consentimiento de pago firmado: el enlace está en ${WEB_URL}. Si no lo envías, sales de la lista.`
  if (p.payment_decisions_closed_at) return 'Ya se sabe qué cursos siguen. Falta que se abra el formulario.'
  return `Confirma o descarta cada curso en ${WEB_URL}, una sola vez. Si no respondes, sales de la lista.`
}

// Etapa del periodo activo, para que /avisos diga algo útil aunque no haya anuncios
function textoEtapa(p: Fila | null, now: Date): string {
  if (!p) return ''
  if (p.type !== 'verano') {
    return ETAPA_REGULAR[p.state] ? `<b>📍 ${esc(p.name)}</b>\n${ETAPA_REGULAR[p.state]}\n\n` : ''
  }
  const limite = { sondeo_abierto: p.survey_closes_at, confirmacion_final: p.confirmation_closes_at, cursos_confirmados: p.change_closes_at, confirmacion_pago: p.payment_closes_at }[p.state as string]
  let t = `<b>📍 ${esc(p.name)}: ${(ETAPA_VERANO[p.state] ?? '').toLowerCase()}</b>\n${queHacer(p)}`
  if (limite && new Date(limite) > now) {
    t += `\n⏰ ${p.state === 'cursos_confirmados' ? 'Plazo para cambiar si tu curso no se abre' : 'Cierra'}: <b>${esc(fecha(limite))}</b>, ${falta(limite, now)}.`
  }
  return t + '\n\n'
}

export async function textoAvisos(db: Deps['db'], now = new Date()): Promise<string> {
  const etapa = (await enMantenimiento(db) ? AVISO_MANTENIMIENTO : '') + textoEtapa(await periodoActivo(db), now)
  const { data, error } = await db
    .from('announcements')
    .select('title, body, created_at, expires_at, is_pinned')
    .is('audience_role', null) // solo avisos para todo público
    .or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(5)
  if (error) throw error
  if (!data?.length) return etapa + (etapa ? 'No hay más avisos por ahora. 🐾' : 'No hay avisos publicados por ahora. 🐾')
  const corto = (s: string) => (s.length > 400 ? s.slice(0, 400) + '…' : s)
  return etapa + '<b>📢 Últimos avisos</b>\n\n' + data.map((a: Record<string, string>) =>
    `${a.is_pinned ? '📌 ' : ''}<b>${esc(a.title)}</b> <i>(${esc(new Date(a.created_at).toLocaleDateString('es-PE', { timeZone: TZ }))})</i>\n${esc(corto(a.body))}`,
  ).join('\n\n')
}

// Texto plano de faq.ts → HTML seguro (**x** → negrita)
export function fmt(s: string): string {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
}

// /ayuda: lista de temas
export function ayudaTemas() {
  return {
    text: '<b>❓ Preguntas frecuentes</b>\nElige un tema 👇',
    reply_markup: {
      inline_keyboard: [
        ...TOPICS.map((t) => [{ text: t.title, callback_data: `faq:${t.key}` }]),
        [{ text: '« Menú principal', callback_data: 'menu' }],
      ],
    },
  }
}

// Preguntas de un tema
export function ayudaTema(key: string) {
  const t = TOPICS.find((x) => x.key === key)
  if (!t) return ayudaTemas()
  const rows = t.faqs.map((f, i) => [{ text: f.q, callback_data: `faq:${t.key}:${i}` }])
  if (t.gem) rows.push([{ text: '🐾 Mi caso es distinto: preguntar a Negrita', url: t.gem }])
  rows.push([{ text: '« Temas', callback_data: 'ayuda' }])
  return { text: `<b>${esc(t.title)}</b>\nElige tu pregunta 👇`, reply_markup: { inline_keyboard: rows } }
}

// Respuesta a una pregunta
export function ayudaRespuesta(key: string, i: number) {
  const t = TOPICS.find((x) => x.key === key)
  const f = t?.faqs[i]
  if (!t || !f) return ayudaTemas()
  const rows = []
  if (t.gem) rows.push([{ text: '🐾 Preguntar mi caso a Negrita', url: t.gem }])
  rows.push([{ text: `« Más de ${t.title.replace(/^\S+\s/, '')}`, callback_data: `faq:${t.key}` }])
  const nota = t.gem ? '\n\n<i>Respuesta general. Para tu caso particular, pregúntale a Negrita con el botón.</i>' : ''
  return { text: `<b>${esc(f.q)}</b>\n\n${fmt(f.a)}${nota}`, reply_markup: { inline_keyboard: rows } }
}

const SALUDO = '¡Guau! 🐾 Soy <b>Negrita</b>, la asistente de SICHA (FIEECS-UNI).\n\n' +
  'Te cuento cómo va el ciclo de verano: demanda, precios estimados, fechas límite y reglas. También respondo sobre matrícula, exámenes y trámites. Elige una opción o escribe un comando:\n\n' +
  '/verano · demanda de cursos\n/precios · precio estimado\n/cierre · hasta cuándo puedes elegir\n/avisos · en qué va el verano\n/ayuda · preguntas frecuentes\n/web · abrir SICHA\n\n' +
  '🔔 Cuando haya novedades del verano te escribo por aquí. Si no quieres, usa /silenciar.'

// Responde un comando y devuelve el mensaje a enviar
export async function responder(cmd: string, db: Deps['db']) {
  if (cmd.startsWith('faq:')) {
    const [, key, i] = cmd.split(':')
    return i === undefined ? ayudaTema(key) : ayudaRespuesta(key, Number(i))
  }
  if (cmd === 'verano' || cmd.startsWith('verano:')) {
    const escuela = cmd.split(':')[1] || 'todos'
    const text = await textoVerano(db, escuela)
    return { text, reply_markup: text === SIN_VERANO ? BOTON_REGLAS : botonesVerano(escuela) }
  }
  switch (cmd) {
    case 'start':
    case 'menu':
      return { text: SALUDO, reply_markup: MENU }
    case 'precios':
      return { text: await textoPrecios(db), reply_markup: BOTON_REGLAS }
    case 'cierre':
      return { text: await textoCierre(db), reply_markup: BOTON_REGLAS }
    case 'avisos':
      return { text: await textoAvisos(db) }
    case 'ayuda':
    case 'help':
      return ayudaTemas()
    case 'web':
      return { text: `🌐 SICHA está en ${WEB_URL}`, reply_markup: { inline_keyboard: [[{ text: 'Abrir SICHA', url: WEB_URL }]] } }
    default:
      return { text: 'No entendí eso 🐶. Usa /start para ver el menú.', reply_markup: MENU }
  }
}

// Avisos automáticos: quien escribe en privado queda suscrito. Un fallo aquí no debe dejar sin respuesta.
async function suscripcion(db: Deps['db'], chatId: number, cmd: string, codigo: string | null, conexion: string | null) {
  try {
    if (conexion) {
      const { data: quien, error } = await db.rpc('telegram_vincular', { p_chat_id: chatId, p_codigo: conexion })
      if (error) throw error
      if (quien) {
        return { text: `✅ <b>Listo, este chat quedó conectado con SICHA</b>\n\nEres <b>${esc(quien)}</b>. Te escribiré por aquí cuando algo dependa de ti.\n\nSi no eres tú, usa /desconectar.` }
      }
    }
    const { data, error } = await db.rpc('telegram_registrar', { p_chat_id: chatId, p_codigo: codigo })
    if (error) throw error
    if (conexion) return { text: `❌ Ese enlace ya se usó o venció. Vuelve a pulsar «Conectar mi Telegram» en ${WEB_URL}/negrita` }
    if (data) return { text: '🧪 Listo: este chat recibirá los avisos de prueba.' }
    if (cmd === 'desconectar') {
      const { error: e } = await db.from('telegram_vinculos').delete().eq('chat_id', chatId)
      if (e) throw e
      return { text: '👌 Listo, este chat ya no está conectado a ninguna cuenta de SICHA. Seguirás recibiendo los avisos generales; para dejarlos usa /silenciar.' }
    }
    if (cmd === 'silenciar' || cmd === 'activar') {
      const { error: e } = await db.from('telegram_suscriptores').update({ activo: cmd === 'activar' }).eq('chat_id', chatId)
      if (e) throw e
      return { text: cmd === 'activar'
        ? '🔔 Listo, te escribiré cuando haya novedades del verano.'
        : '🔕 Listo, ya no te enviaré avisos. Puedes seguir preguntándome cuando quieras, y volver a recibirlos con /activar.' }
    }
  } catch (e) {
    console.error('Error guardando la suscripción', e)
    if (conexion || ['silenciar', 'activar', 'desconectar'].includes(cmd)) return { text: 'Uy, no pude guardar el cambio 😿. Intenta de nuevo en unos minutos.' }
  }
  return null
}

// /verano@NegritaBot extra → "verano"
export function comando(text: string): string {
  const m = text.trim().match(/^\/([a-zA-Z_]+)(@\w+)?/)
  return m ? m[1].toLowerCase() : ''
}

// deno-lint-ignore no-explicit-any
export async function handleUpdate(update: any, { db, tg }: Deps) {
  let chatId: number | undefined
  let messageId: number | undefined
  let cmd = ''
  let privado = false
  let codigo: string | null = null
  let conexion: string | null = null

  if (update.callback_query) {
    const q = update.callback_query
    await tg('answerCallbackQuery', { callback_query_id: q.id })
    chatId = q.message?.chat?.id
    messageId = q.message?.message_id
    privado = q.message?.chat?.type === 'private'
    cmd = String(q.data ?? '')
  } else if (update.message?.text) {
    chatId = update.message.chat.id
    cmd = comando(update.message.text)
    privado = update.message.chat.type === 'private'
    codigo = update.message.text.match(/^\/start prueba_(\w+)$/)?.[1] ?? null
    conexion = update.message.text.match(/^\/start c_(\w+)$/)?.[1] ?? null
    // En grupos solo respondemos a comandos, para no interrumpir conversaciones
    if (!cmd && update.message.chat.type !== 'private') return
  } else {
    return
  }
  if (!chatId) return

  let msg
  try {
    msg = (privado ? await suscripcion(db, chatId, cmd, codigo, conexion) : null) ?? await responder(cmd, db)
  } catch (e) {
    console.error('Error consultando SICHA', e)
    msg = { text: 'Uy, no pude consultar SICHA en este momento 😿. Intenta de nuevo en unos minutos.' }
  }
  const base = { chat_id: chatId, parse_mode: 'HTML', disable_web_page_preview: true, ...msg }
  // Navegar por las preguntas o por escuelas reemplaza el mismo mensaje (no llena el chat)
  const navega = messageId && (cmd === 'ayuda' || cmd.startsWith('faq:') || cmd.startsWith('verano:'))
  if (navega) {
    const r = await tg('editMessageText', { ...base, message_id: messageId })
    // Si nada cambió desde la última vez, Telegram lo rechaza: el mensaje ya está al día
    if (r?.ok || String(r?.description ?? '').includes('message is not modified')) return
  }
  await tg('sendMessage', base)
}
