/* La demanda se vuelve a leer cada cierto tiempo, no con cada voto: el 27 de diciembre, con cientos
   de alumnos a la vez, avisar cada voto a todas las páginas abiertas saturó el plan gratis. */
export const DEMAND_REFRESH_MS = 120_000

/* Llama a `reload` cada 2 minutos mientras la pestaña está visible; si estaba oculta, al volver.
   Cada página espera un tiempo algo distinto para que no pregunten todas a la vez.
   Quien llama hace la primera carga. Devuelve la función para dejar de actualizar. */
export function watchDemand(reload) {
  let timer = null
  let due = false

  function next() {
    timer = setTimeout(() => {
      if (document.visibilityState !== 'visible') { due = true; return }
      run()
    }, DEMAND_REFRESH_MS * (0.8 + Math.random() * 0.4))
  }
  function run() { due = false; reload(); next() }
  const onVisible = () => { if (due && document.visibilityState === 'visible') run() }

  document.addEventListener('visibilitychange', onVisible)
  next()
  return () => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}
