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
  { command: 'ayuda', description: 'Matrícula, extracurriculares, semilleros y asociaciones' },
  { command: 'web', description: 'Abrir SICHA en el navegador' },
]

import { TOPICS } from './faq.ts'

const MENU = {
  inline_keyboard: [
    [{ text: '☀️ Demanda verano', callback_data: 'verano' }, { text: '⏰ Cierre del sondeo', callback_data: 'cierre' }],
    [{ text: '📢 Avisos', callback_data: 'avisos' }, { text: '❓ Preguntas frecuentes', callback_data: 'ayuda' }],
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
  'Te cuento cómo va el sondeo de verano, cuándo cierra y los últimos avisos. Elige una opción o escribe un comando:\n\n' +
  '/verano · demanda de cursos\n/cierre · fecha de cierre del sondeo\n/avisos · últimos anuncios\n/ayuda · preguntas frecuentes\n/web · abrir SICHA'

// Responde un comando y devuelve el mensaje a enviar
export async function responder(cmd: string, db: Deps['db']) {
  if (cmd.startsWith('faq:')) {
    const [, key, i] = cmd.split(':')
    return i === undefined ? ayudaTema(key) : ayudaRespuesta(key, Number(i))
  }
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
      return ayudaTemas()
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
  let messageId: number | undefined
  let cmd = ''

  if (update.callback_query) {
    const q = update.callback_query
    await tg('answerCallbackQuery', { callback_query_id: q.id })
    chatId = q.message?.chat?.id
    messageId = q.message?.message_id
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
  const base = { chat_id: chatId, parse_mode: 'HTML', disable_web_page_preview: true, ...msg }
  // Navegar por las preguntas frecuentes reemplaza el mismo mensaje (no llena el chat)
  const navega = messageId && (cmd === 'ayuda' || cmd.startsWith('faq:'))
  if (navega) {
    const r = await tg('editMessageText', { ...base, message_id: messageId })
    if (r?.ok) return
  }
  await tg('sendMessage', base)
}
