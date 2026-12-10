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
  { command: 'cierre', description: '¿Hasta cuándo está abierto el sondeo?' },
  { command: 'avisos', description: 'Últimos anuncios de SICHA' },
  { command: 'ayuda', description: 'Preguntas frecuentes y asistentes' },
  { command: 'web', description: 'Abrir SICHA en el navegador' },
]

// Mismos Gems que la web (src/modules/student/negrita/negrita.config.js)
export const GEMS = [
  { title: '📚 Matrícula regular', url: 'https://gemini.google.com/gem/1cGQIJsY6J5Wam976MEPG05gDKLsDzF0p?usp=sharing' },
  { title: '🧮 Horas extracurriculares', url: 'https://gemini.google.com/gem/1eFd-EGredll9U3l6848EXwBfdDjtZwrM?usp=sharing' },
  { title: '🔬 Semilleros', url: 'https://gemini.google.com/gem/15hcuYcxldiB1n3gHl3BeoKGAZcZ7_rD5?usp=sharing' },
  { title: '🤝 Asociaciones', url: 'https://gemini.google.com/gem/1eapugSBnfoG-1qLgpktU270rtA5La1ev?usp=sharing' },
]

// Preguntas frecuentes. Se completarán con el contenido de los Gems.
export const FAQ: { q: string; a: string }[] = [
  {
    q: '¿Qué es el sondeo de verano?',
    a: 'Es una encuesta para saber cuántos alumnos quieren llevar cada curso en verano. Si un curso llega al mínimo de interesados (normalmente 15), la facultad evalúa abrirlo. Puedes elegir hasta 2 cursos y cambiarlos hasta el cierre.',
  },
  {
    q: '¿Llegar a 15 asegura que se abra el curso?',
    a: 'No. Alcanzar el mínimo hace que la facultad lo evalúe; la apertura la decide la facultad.',
  },
  {
    q: '¿SICHA reemplaza la matrícula oficial?',
    a: 'No. SICHA ayuda a planificar y coordinar; la matrícula oficial se sigue haciendo en el sistema de la UNI.',
  },
]

const MENU = {
  inline_keyboard: [
    [{ text: '☀️ Demanda verano', callback_data: 'verano' }, { text: '⏰ Cierre del sondeo', callback_data: 'cierre' }],
    [{ text: '📢 Avisos', callback_data: 'avisos' }, { text: '❓ Ayuda', callback_data: 'ayuda' }],
    [{ text: '🌐 Abrir SICHA', url: WEB_URL }],
  ],
}

export function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function fecha(iso: string): string {
  return new Date(iso).toLocaleString('es-PE', {
    timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit',
  })
}

function falta(iso: string, now: Date): string {
  const ms = new Date(iso).getTime() - now.getTime()
  if (ms <= 0) return 'ya cerró'
  const h = Math.floor(ms / 3_600_000)
  const d = Math.floor(h / 24)
  if (d >= 1) return `faltan ${d} día${d === 1 ? '' : 's'} y ${h % 24} h`
  const m = Math.floor((ms % 3_600_000) / 60_000)
  return `faltan ${h} h ${m} min`
}

// Periodo de verano vigente: el activo o, si no hay, el más reciente
async function periodoVerano(db: Deps['db']) {
  const { data, error } = await db
    .from('academic_periods')
    .select('id, code, name, state, survey_closes_at, is_active, default_min_interested')
    .eq('type', 'verano')
    .order('is_active', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw error
  return data?.[0] ?? null
}

export async function textoVerano(db: Deps['db']): Promise<string> {
  const p = await periodoVerano(db)
  if (!p) return 'Todavía no hay un ciclo de verano registrado en SICHA. 🐾'
  const { data, error } = await db
    .from('v_summer_demand')
    .select('course_code, course_name, interested, min_interested, course_status')
    .eq('period_id', p.id)
    .order('interested', { ascending: false })
    .order('course_code')
  if (error) throw error
  if (!data?.length) return `<b>${esc(p.name)}</b>\nAún nadie ha elegido cursos en el sondeo.`

  const top = data.slice(0, 30)
  const lineas = top.map((r: Record<string, unknown>) => {
    const n = Number(r.interested), min = Number(r.min_interested)
    const icono = r.course_status === 'confirmado' ? '✅'
      : r.course_status === 'descartado' ? '❌'
      : n >= min ? '🟢' : '⚪'
    return `${icono} <b>${esc(r.course_code)}</b> ${esc(r.course_name)}: ${n}/${min}`
  })
  const llegan = data.filter((r: Record<string, unknown>) => Number(r.interested) >= Number(r.min_interested)).length
  let t = `<b>☀️ ${esc(p.name)}: demanda del sondeo</b>\n`
  t += `${llegan} de ${data.length} cursos alcanzan el mínimo.\n\n`
  t += lineas.join('\n')
  if (data.length > top.length) t += `\n… y ${data.length - top.length} cursos más en la web.`
  t += '\n\n🟢 alcanzó el mínimo · ⚪ aún no · ✅ confirmado · ❌ descartado'
  t += '\nLlegar al mínimo no asegura la apertura; la decide la facultad.'
  return t
}

export async function textoCierre(db: Deps['db'], now = new Date()): Promise<string> {
  const p = await periodoVerano(db)
  if (!p) return 'Todavía no hay un ciclo de verano registrado en SICHA. 🐾'
  if (!p.survey_closes_at) return `<b>${esc(p.name)}</b>\nLa fecha de cierre del sondeo aún no está definida.`
  const cerrado = new Date(p.survey_closes_at) <= now
  return `<b>⏰ ${esc(p.name)}</b>\n` + (cerrado
    ? `El sondeo cerró el ${esc(fecha(p.survey_closes_at))}.`
    : `El sondeo cierra el <b>${esc(fecha(p.survey_closes_at))}</b> (hora de Lima), ${falta(p.survey_closes_at, now)}.\nHasta entonces puedes cambiar tus cursos en ${WEB_URL}`)
}

export async function textoAvisos(db: Deps['db'], now = new Date()): Promise<string> {
  const { data, error } = await db
    .from('announcements')
    .select('title, body, created_at, expires_at, is_pinned')
    .is('audience_role', null) // solo avisos para todo público
    .or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(5)
  if (error) throw error
  if (!data?.length) return 'No hay avisos publicados por ahora. 🐾'
  const corto = (s: string) => (s.length > 400 ? s.slice(0, 400) + '…' : s)
  return '<b>📢 Últimos avisos</b>\n\n' + data.map((a: Record<string, string>) =>
    `${a.is_pinned ? '📌 ' : ''}<b>${esc(a.title)}</b> <i>(${esc(new Date(a.created_at).toLocaleDateString('es-PE', { timeZone: TZ }))})</i>\n${esc(corto(a.body))}`,
  ).join('\n\n')
}

export function textoAyuda(): string {
  return '<b>❓ Preguntas frecuentes</b>\n\n' +
    FAQ.map((f) => `<b>${esc(f.q)}</b>\n${esc(f.a)}`).join('\n\n') +
    '\n\n¿Tu duda es de un trámite? Abre el asistente del tema 👇'
}

const AYUDA_BOTONES = { inline_keyboard: GEMS.map((g) => [{ text: g.title, url: g.url }]) }

const SALUDO = '¡Guau! 🐾 Soy <b>Negrita</b>, la asistente de SICHA (FIEECS-UNI).\n\n' +
  'Te cuento cómo va el sondeo de verano, cuándo cierra y los últimos avisos. Elige una opción o escribe un comando:\n\n' +
  '/verano · demanda de cursos\n/cierre · fecha de cierre del sondeo\n/avisos · últimos anuncios\n/ayuda · preguntas frecuentes\n/web · abrir SICHA'

// Responde un comando y devuelve el mensaje a enviar
export async function responder(cmd: string, db: Deps['db']) {
  switch (cmd) {
    case 'start':
    case 'menu':
      return { text: SALUDO, reply_markup: MENU }
    case 'verano':
      return { text: await textoVerano(db) }
    case 'cierre':
      return { text: await textoCierre(db) }
    case 'avisos':
      return { text: await textoAvisos(db) }
    case 'ayuda':
    case 'help':
      return { text: textoAyuda(), reply_markup: AYUDA_BOTONES }
    case 'web':
      return { text: `🌐 SICHA está en ${WEB_URL}`, reply_markup: { inline_keyboard: [[{ text: 'Abrir SICHA', url: WEB_URL }]] } }
    default:
      return { text: 'No entendí eso 🐶. Usa /start para ver el menú.', reply_markup: MENU }
  }
}

// /verano@NegritaBot extra → "verano"
export function comando(text: string): string {
  const m = text.trim().match(/^\/([a-zA-Z_]+)(@\w+)?/)
  return m ? m[1].toLowerCase() : ''
}

// deno-lint-ignore no-explicit-any
export async function handleUpdate(update: any, { db, tg }: Deps) {
  let chatId: number | undefined
  let cmd = ''

  if (update.callback_query) {
    const q = update.callback_query
    await tg('answerCallbackQuery', { callback_query_id: q.id })
    chatId = q.message?.chat?.id
    cmd = String(q.data ?? '')
  } else if (update.message?.text) {
    chatId = update.message.chat.id
    cmd = comando(update.message.text)
    // En grupos solo respondemos a comandos, para no interrumpir conversaciones
    if (!cmd && update.message.chat.type !== 'private') return
  } else {
    return
  }
  if (!chatId) return

  let msg
  try {
    msg = await responder(cmd, db)
  } catch (e) {
    console.error('Error consultando SICHA', e)
    msg = { text: 'Uy, no pude consultar SICHA en este momento 😿. Intenta de nuevo en unos minutos.' }
  }
  await tg('sendMessage', { chat_id: chatId, parse_mode: 'HTML', disable_web_page_preview: true, ...msg })
}
