import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { supabase } from '../../../../services/supabase'
import { getDemand } from '../../../../services/summer.service'

/* Demanda del verano en vivo: alumnos por curso (total, sí o sí, opcional) y precio estimado.
   Agrupa las ráfagas de cambios en una sola recarga. */
export function useSummerDemand(periodId) {
  const [rows, setRows] = useState([])
  const timer = useRef(null)
  const id = useId()
  const reload = useCallback(() => getDemand(periodId).then(setRows).catch(() => {}), [periodId])

  useEffect(() => {
    if (!periodId) return
    reload()
    const later = () => { clearTimeout(timer.current); timer.current = setTimeout(reload, 1000) }
    const channel = supabase.channel(`summer-live-${periodId}-${id}`)
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'summer_demand_counts', filter: `period_id=eq.${periodId}` }, later)
      .subscribe()
    return () => { clearTimeout(timer.current); supabase.removeChannel(channel) }
  }, [periodId, reload, id])

  return { rows, reload }
}
