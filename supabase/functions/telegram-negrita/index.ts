// =====================================================================
// SICHA · Negrita en Telegram (Supabase Edge Function)
// =====================================================================
// Telegram llama a esta función cada vez que alguien le escribe al bot
// (webhook). La función lee datos PÚBLICOS de SICHA y responde.
//
// Secretos que se guardan en Supabase (Edge Functions → Secrets):
//   TELEGRAM_BOT_TOKEN       token que entrega @BotFather (nunca en el repo)
//   TELEGRAM_WEBHOOK_SECRET  texto al azar; Telegram lo manda en cada aviso
//                            para probar que el mensaje viene de Telegram
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY los pone Supabase solo.
//
// Se despliega con verify_jwt = false (Telegram no manda sesión de Supabase);
// la protección es TELEGRAM_WEBHOOK_SECRET.
//
// Activación (una sola vez, después de guardar los secretos):
//   abrir en el navegador  <URL de la función>?setup=<TELEGRAM_WEBHOOK_SECRET>
//   Eso registra el webhook y el menú de comandos en Telegram.
// =====================================================================

import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleUpdate, COMMANDS, type Deps } from './bot.ts'
import { enviarAvisos } from './avisos.ts'

const TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN') ?? ''
const SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') ?? ''

const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
)

async function tg(method: string, body: unknown) {
  const res = await fetch(`https://api.telegram.org/bot${TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!json.ok) console.error(`Telegram ${method} falló`, json.description ?? res.status)
  return json
}

const deps: Deps = { db, tg }

Deno.serve(async (req) => {
  if (!TOKEN || !SECRET) return new Response('Faltan secretos del bot', { status: 500 })
  const url = new URL(req.url)

  // Activación: registra el webhook y los comandos
  if (req.method === 'GET' && url.searchParams.has('setup')) {
    if (url.searchParams.get('setup') !== SECRET) return new Response('No autorizado', { status: 401 })
    // Dentro de Supabase, req.url no trae /functions/v1: se arma la URL pública
    const hook = `${Deno.env.get('SUPABASE_URL')}/functions/v1/telegram-negrita`
    const a = await tg('setWebhook', {
      url: hook,
      secret_token: SECRET,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: true,
    })
    const b = await tg('setMyCommands', { commands: COMMANDS })
    const ok = a.ok && b.ok
    return new Response(ok ? '¡Listo! Negrita ya responde en Telegram 🐾' : 'Algo falló, revisa los logs de la función',
      { status: ok ? 200 : 500, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  }

  if (req.method !== 'POST') return new Response('Negrita 🐾', { status: 200 })

  // Avisos automáticos: llama el minutero de la base (telegram_minutero) con su propio token.
  // Se responde enseguida y se envía en segundo plano, porque pg_net solo espera unos segundos.
  const token = req.headers.get('x-sicha-token')
  if (token) {
    const { data } = await db.from('telegram_config').select('token').single()
    if (!data?.token || token !== data.token) return new Response('No autorizado', { status: 401 })
    const { comandos } = await req.json().catch(() => ({}))
    const tarea = comandos ? tg('setMyCommands', { commands: COMMANDS }) : enviarAvisos(deps)
    // @ts-ignore EdgeRuntime lo pone Supabase
    EdgeRuntime.waitUntil(tarea.catch((e: unknown) => console.error('Error enviando avisos', e)))
    return new Response('ok')
  }

  if (req.headers.get('x-telegram-bot-api-secret-token') !== SECRET) {
    return new Response('No autorizado', { status: 401 })
  }

  try {
    await handleUpdate(await req.json(), deps)
  } catch (e) {
    console.error('Error atendiendo mensaje', e)
  }
  // Siempre 200: si no, Telegram reintenta el mismo mensaje una y otra vez
  return new Response('ok')
})
