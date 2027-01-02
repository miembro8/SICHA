// Avisos automáticos: la base anota qué pasó (telegram_avisos) y aquí se escribe y se envía.

import { esc, falta, fecha, nombreCurso, soles, WEB_URL, type Deps } from './bot.ts'

// deno-lint-ignore no-explicit-any
type Fila = Record<string, any>

const PIE = '\n\n<i>¿No quieres estos avisos? Escribe /silenciar</i>'
const POR_TANDA = 25 // Telegram admite unos 30 mensajes por segundo
const MAX_MS = 50_000 // el minutero vuelve a llamar cada minuto si queda algo

async function listaCursos(db: Deps['db'], periodo: string, ids?: string[]): Promise<string[]> {
  let q = db.from('v_summer_demand').select('course_id, course_code, course_name, has_letter')
    .eq('period_id', periodo).eq('course_status', 'confirmado').order('course_name')
  if (ids) q = q.in('course_id', ids)
  const { data, error } = await q
  if (error) throw error
  const filas = (data ?? []).map((r: Fila) => `✅ <b>${esc(nombreCurso(r.course_name))}</b> <i>${esc(r.course_code)}</i>${r.has_letter ? ' · con carta' : ''}`)
  return filas.length > 30 ? [...filas.slice(0, 30), `… y ${filas.length - 30} más en /verano`] : filas
}

const MAX_CAMBIOS = 20 // caben de sobra en un mensaje (4096 caracteres)
const titulo = (r: Fila) => `<b>${esc(nombreCurso(r.name ?? r.course_name))}</b> <i>${esc(r.code ?? r.course_code)}</i>`
// Los docentes se guardan en mayúsculas, uno por línea
const docentes = (t: string) => esc(t.split('\n').map((n) =>
  n.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())).join(' y '))

function textoCambios(tipo: string, nombre: string, cambios: Fila[]): string | null {
  if (!cambios.length) return null
  const uno = cambios.length === 1
  const nuevo = cambios.every((c) => c.antes == null)
  const lista = cambios.slice(0, MAX_CAMBIOS).map((c) => {
    if (tipo === 'precio') {
      return `${titulo(c)}\n` + (c.antes == null ? '' : `Antes: ${soles(c.antes)}\nAhora: `) + `<b>${soles(c.ahora)}</b> por alumno`
    }
    if (tipo === 'docente') return `${titulo(c)}\nAntes: ${docentes(c.antes)}\nAhora: <b>${docentes(c.ahora)}</b>`
    return `${titulo(c)}\n` + (c.docentes ? `Docente: ${docentes(c.docentes)}\n` : '') +
      (c.antes == null ? '' : `\nAntes:\n${esc(c.antes)}\n\nAhora:\n`) + `<b>${esc(c.ahora)}</b>`
  })
  if (cambios.length > MAX_CAMBIOS) lista.push(`… y ${cambios.length - MAX_CAMBIOS} más en ${WEB_URL}`)
  const cuerpo = lista.join('\n\n')
  if (tipo === 'precio') {
    return `<b>💰 ${nombre}: ${nuevo ? 'ya hay precio' : 'cambió el precio'}</b>\n\n${cuerpo}\n\nEs un estimado: también se mueve según cuántos alumnos haya. Míralo en /precios${PIE}`
  }
  if (tipo === 'docente') {
    return `<b>👩‍🏫 ${nombre}: ${uno ? 'cambió el docente' : 'cambiaron docentes'}</b>\n\n${cuerpo}\n\nEl horario puede cambiar; te aviso cuando salga el nuevo.${PIE}`
  }
  const que = nuevo ? (uno ? 'ya hay un horario' : 'ya hay horarios') : uno ? 'cambió un horario' : 'cambiaron horarios'
  return `<b>🗓 ${nombre}: ${que}</b>\n\n${cuerpo}\n\nRevisa que no se cruce con tus otros cursos en ${WEB_URL}${PIE}`
}

async function textoPrecioFinal(db: Deps['db'], periodo: string, nombre: string): Promise<string | null> {
  const [d, s] = await Promise.all([
    db.from('v_summer_demand').select('course_id, course_code, course_name, course_status, interested, min_interested, price_per_student')
      .eq('period_id', periodo).in('course_status', ['confirmado', 'descartado']).order('course_name'),
    db.from('summer_course_settings').select('course_id, payment_dropped_at').eq('period_id', periodo),
  ])
  if (d.error || s.error) throw d.error ?? s.error
  const cerrados = new Set((s.data ?? []).filter((r: Fila) => r.payment_dropped_at).map((r: Fila) => r.course_id))
  const alumnos = (n: unknown) => `${n} alumno${Number(n) === 1 ? '' : 's'}`
  const abren = (d.data ?? []).filter((r: Fila) => r.course_status === 'confirmado' && r.price_per_student != null)
  const lista = [
    ...abren.map((r: Fila) => `✅ ${titulo(r)}\n<b>${soles(r.price_per_student)}</b> por alumno · ${alumnos(r.interested)}`),
    ...(d.data ?? []).filter((r: Fila) => cerrados.has(r.course_id))
      .map((r: Fila) => `❌ ${titulo(r)}\nSe cerró: quedaron ${r.interested} de ${alumnos(r.min_interested)}`),
  ]
  if (!lista.length) return null
  if (lista.length > MAX_CAMBIOS) lista.splice(MAX_CAMBIOS, lista.length, `… y ${lista.length - MAX_CAMBIOS} más en ${WEB_URL}`)
  return `<b>🔒 ${nombre}: ${abren.length ? 'precios definitivos' : 'cerró la confirmación final'}</b>\n\n${lista.join('\n\n')}` +
    (abren.length ? '\n\nLos precios ya no cambian.' : '') + PIE
}

// Texto del aviso con los datos de ahora, o null si ya no corresponde enviarlo
export async function textoAviso(db: Deps['db'], a: Fila, now = new Date()): Promise<string | null> {
  if (a.tipo === 'mantenimiento_inicio') {
    const mensaje = a.cambios?.[0]?.mensaje
    return `<b>🛠 SICHA está en mantenimiento</b>\n\nPor ahora no se puede entrar ni hacer cambios. Lo que ya guardaste sigue igual.` +
      (mensaje ? `\n\n${esc(mensaje)}` : '') + `\n\nTe aviso cuando vuelva.${PIE}`
  }
  if (a.tipo === 'mantenimiento_fin') {
    return `<b>✅ SICHA ya está disponible</b>\n\nTerminó el mantenimiento. Ya puedes entrar en ${WEB_URL}${PIE}`
  }

  const { data: p, error } = await db.from('academic_periods')
    .select('id, name, type, state, is_active, survey_closes_at, confirmation_closes_at, change_closes_at, payment_closes_at, payment_decisions_closed_at, payment_form_opened_at, payment_closed_at')
    .eq('id', a.period_id).maybeSingle()
  if (error) throw error
  if (!p?.is_active || p.type !== 'verano') return null

  const nombre = esc(p.name)
  const vigente = (iso: string | null) => iso && new Date(iso) > now ? iso : null
  const cierra = (iso: string | null) => vigente(iso) ? `\n\n⏰ Cierra el <b>${esc(fecha(iso!))}</b>, ${falta(iso!, now)}.` : ''

  if (a.tipo === 'etapa') {
    switch (p.state) {
      case 'sondeo_abierto':
        return `<b>☀️ ${nombre}: se abrió el sondeo 1</b>\n\nElige tus cursos, hasta 2, en ${WEB_URL}${cierra(p.survey_closes_at)}${PIE}`
      case 'cursos_en_evaluacion':
        return `<b>🔒 ${nombre}: cerró el sondeo 1</b>\n\nAhora se evalúa qué cursos se pueden abrir. En el sondeo 2 podrás decidir de nuevo; te aviso cuando empiece.` +
          (vigente(p.confirmation_closes_at) ? `\n\n📅 El sondeo 2 cerrará el <b>${esc(fecha(p.confirmation_closes_at))}</b>.` : '') + PIE
      case 'confirmacion_final':
        return `<b>☀️ ${nombre}: se abrió el sondeo 2</b>\n\nDecide de nuevo en ${WEB_URL}. Si no cambias nada, sigues contando en los cursos que ya elegiste.${cierra(p.confirmation_closes_at)}${PIE}`
      case 'sondeo_2_cerrado':
        return `<b>🔒 ${nombre}: cerró el sondeo 2</b>\n\nYa no se aceptan cambios. Te aviso qué cursos se abren.${PIE}`
      case 'cursos_confirmados': {
        const cursos = await listaCursos(db, p.id)
        const plazo = vigente(p.change_closes_at)
        return `<b>📋 ${nombre}: ya se sabe qué cursos se abren</b>\n\n${cursos.join('\n') || 'No se abre ningún curso.'}` +
          (plazo && cursos.length ? `\n\nSi tu curso no está en la lista, puedes pasar a otro hasta el <b>${esc(fecha(plazo))}</b> en ${WEB_URL}` : '') + PIE
      }
      case 'confirmacion_pago': {
        if (p.payment_form_opened_at) {
          return `<b>📝 ${nombre}: ya puedes enviar tu formulario</b>\n\nSi confirmaste un curso y sigue abierto, envía tus datos y tu consentimiento de pago firmado. El enlace está en ${WEB_URL}. Si no lo envías, sales de la lista. En un curso con carta tu lugar ya es fijo, pero igual envíalo.${cierra(p.payment_closes_at)}${PIE}`
        }
        if (p.payment_decisions_closed_at) return null
        // Si todos los cursos se abren, este es el primer aviso que los nombra
        const cursos = await listaCursos(db, p.id)
        return `<b>📝 ${nombre}: confirma o descarta tus cursos</b>\n\n${cursos.length ? `Se abren:\n${cursos.join('\n')}\n\n` : ''}Si elegiste uno de ellos, confírmalo o descártalo en ${WEB_URL}. Lo decides una sola vez y, si no respondes, sales de la lista. En un curso con carta tu lugar ya es fijo.${cierra(p.payment_closes_at)}${PIE}`
      }
      case 'horario_publicado':
        return `<b>🗓 ${nombre}: ya está el horario guía</b>\n\nMíralo en ${WEB_URL}. Falta tu matrícula oficial: SICHA no te matricula.${PIE}`
      default:
        return null
    }
  }

  if (a.tipo === 'fecha' || a.tipo === 'recordatorio') {
    const sondeo1 = ['configuracion', 'sondeo_abierto'].includes(p.state)
    const sondeo2 = ['cursos_en_evaluacion', 'confirmacion_final'].includes(p.state)
    const pago = p.state === 'confirmacion_pago'
    const formulario = Boolean(p.payment_form_opened_at)
    if (pago && p.payment_decisions_closed_at && !formulario) return null   // se prepara el acceso
    const iso = vigente(sondeo1 ? p.survey_closes_at : sondeo2 ? p.confirmation_closes_at : pago ? p.payment_closes_at
      : p.state === 'cursos_confirmados' ? p.change_closes_at : null)
    if (!iso) return null
    const cual = sondeo1 ? 'sondeo 1' : 'sondeo 2'
    if (a.tipo === 'recordatorio') {
      if (!['sondeo_abierto', 'confirmacion_final', 'confirmacion_pago'].includes(p.state)) return null
      if (new Date(iso).getTime() !== new Date(a.limite).getTime()) return null // cambiaron la fecha
      if (pago && !formulario) {
        return `<b>⏰ ${nombre}: último día para confirmar o descartar</b>\n\nVence el <b>${esc(fecha(iso))}</b>, ${falta(iso, now)}. Si no respondes en ${WEB_URL}, sales de la lista.${PIE}`
      }
      if (pago) {
        return `<b>⏰ ${nombre}: último día para enviar tu formulario</b>\n\nVence el <b>${esc(fecha(iso))}</b>, ${falta(iso, now)}. Si te falta enviar el formulario con tu consentimiento de pago, hazlo antes o sales de la lista. El enlace está en ${WEB_URL}${PIE}`
      }
      return `<b>⏰ ${nombre}: el ${cual} está por cerrar</b>\n\nCierra el <b>${esc(fecha(iso))}</b>, ${falta(iso, now)}. No lo dejes para el final: elige o cambia tus cursos en ${WEB_URL}${PIE}`
    }
    if (pago) {
      return `<b>📅 ${nombre}: fecha de la confirmación final</b>\n\nTienes hasta el <b>${esc(fecha(iso))}</b>, ${falta(iso, now)}, ${formulario ? 'para enviar el formulario con tus datos y tu consentimiento de pago firmado. El enlace está en' : 'para confirmar o descartar tus cursos en'} ${WEB_URL}${PIE}`
    }
    if (!sondeo1 && !sondeo2) {
      return `<b>📅 ${nombre}: plazo para cambiar de curso</b>\n\nSi tu curso no se abre, puedes pasar a otro hasta el <b>${esc(fecha(iso))}</b> en ${WEB_URL}${PIE}`
    }
    const abierto = ['sondeo_abierto', 'confirmacion_final'].includes(p.state)
    return `<b>📅 ${nombre}: fecha del ${cual}</b>\n\nCierra el <b>${esc(fecha(iso))}</b>, ${falta(iso, now)}.\n` +
      (abierto ? `Ya está abierto: elige tus cursos en ${WEB_URL}` : 'Todavía no se abre; te aviso por aquí cuando empiece.') + PIE
  }

  if (['precio', 'docente', 'horario'].includes(a.tipo)) {
    const { data, error: e } = await db.rpc('telegram_ver_cambios', { p_aviso_id: a.id })
    if (e) throw e
    return textoCambios(a.tipo, nombre, data ?? [])
  }

  if (a.tipo === 'precio_final') return p.payment_closed_at ? await textoPrecioFinal(db, p.id, nombre) : null

  if (a.tipo === 'cursos') {
    const cursos = await listaCursos(db, p.id, a.curso_ids)
    if (!cursos.length) return null
    const elegir = ['sondeo_abierto', 'confirmacion_final'].includes(p.state)
    return `<b>☀️ ${nombre}: ${cursos.length === 1 ? 'se abrió un curso' : 'se abrieron cursos'}</b>\n\n${cursos.join('\n')}\n\n` +
      (elegir ? `Puedes elegirlo en ${WEB_URL}` : 'Mira cómo va todo en /verano') +
      (['cursos_confirmados', 'confirmacion_pago', 'horarios_en_elaboracion'].includes(p.state) ? '' : '\nPara que se dicte también debe llegar al mínimo de alumnos, salvo que tenga carta.') + PIE
  }
  return null
}

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms))

export async function enviarAvisos({ db, tg }: Deps, now = new Date(), esperar = pausa) {
  const inicio = Date.now()
  const rpc = async (f: string, args: unknown) => {
    const { data, error } = await db.rpc(f, args)
    if (error) throw error
    return data
  }

  // 1. Escribir los avisos que ya cumplieron su espera
  const { data: avisos, error } = await db.from('telegram_avisos').select('*')
    .eq('estado', 'pendiente').lte('enviar_desde', now.toISOString()).order('id')
  if (error) throw error
  for (const a of avisos ?? []) {
    const texto = await textoAviso(db, a, now)
    if (texto) {
      await rpc('telegram_repartir', { p_aviso_id: a.id, p_desde: a.enviar_desde, p_texto: texto })
    } else {
      const { error: e } = await db.from('telegram_avisos').update({ estado: 'omitido' })
        .eq('id', a.id).eq('estado', 'pendiente').eq('enviar_desde', a.enviar_desde)
      if (e) throw e
    }
  }

  // De noche llegan sin sonido
  const hora = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', hour: 'numeric', hourCycle: 'h23' }).format(now))
  const silencio = hora >= 22 || hora < 7

  // 2. Enviarlos por tandas
  while (Date.now() - inicio < MAX_MS) {
    const tanda: Fila[] = await rpc('telegram_tomar_entregas', { p_max: POR_TANDA }) ?? []
    if (!tanda.length) return
    const t0 = Date.now()
    let espera = 0
    await Promise.all(tanda.map(async (e) => {
      let r: Fila
      try {
        r = await tg('sendMessage', {
          chat_id: e.chat_id, text: e.texto, parse_mode: 'HTML',
          disable_web_page_preview: true, disable_notification: silencio,
        })
      } catch {
        r = {}
      }
      const resultado = r?.ok ? 'ok'
        : r?.error_code === 403 || /chat not found/i.test(r?.description ?? '') ? 'bloqueado'
        : r?.error_code === 429 ? 'espera' : 'error'
      if (resultado === 'espera') espera = Math.max(espera, Number(r.parameters?.retry_after ?? 5) * 1000)
      await rpc('telegram_marcar', { p_aviso_id: e.aviso_id, p_chat_id: e.chat_id, p_resultado: resultado })
    }))
    if (espera > MAX_MS) return
    await esperar(Math.max(espera, 1000 - (Date.now() - t0), 0))
  }
}
