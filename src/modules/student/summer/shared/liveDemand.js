import { supabase } from '../../../../services/supabase'

/* Cada voto avisa a todas las páginas abiertas, y cada recarga baja la demanda completa.
   Con muchos alumnos a la vez eso gasta la descarga del plan gratis: como máximo una cada 30 s. */
export const DEMAND_REFRESH_MS = 30_000
const BURST_MS = 1_000   // el primer cambio tras un rato sin votos se ve casi al momento

/* Llama a `reload` cuando cambia la demanda del periodo. Con la pestaña oculta espera a que
   vuelva a verse. Quien llama hace la primera carga. Devuelve la función para dejar de escuchar. */
export function watchDemand(channelName, periodId, reload) {
  let timer = null
  let pending = false
  let last = Date.now()

  function run() {
    timer = null
    if (document.visibilityState !== 'visible') return
    pending = false
    last = Date.now()
    reload()
  }
  function schedule() {
    if (pending && !timer) timer = setTimeout(run, Math.max(BURST_MS, last + DEMAND_REFRESH_MS - Date.now()))
  }
  const onChange = () => { pending = true; schedule() }
  const onVisible = () => { if (document.visibilityState === 'visible') schedule() }

  document.addEventListener('visibilitychange', onVisible)
  const channel = supabase.channel(channelName)
    .on('postgres_changes',
      { event: '*', schema: 'public', table: 'summer_demand_counts', filter: `period_id=eq.${periodId}` }, onChange)
    .subscribe()

  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisible)
    supabase.removeChannel(channel)
  }
}
