import { useCallback, useEffect, useState } from 'react'
import { getDemand } from '../../../../services/summer.service'
import { watchDemand } from './liveDemand'

/* Demanda del verano, al día cada 2 minutos: alumnos por curso (total, sí o sí, opcional) y precio estimado.
   `reload` la trae al momento (por ejemplo, tras guardar el propio voto). */
export function useSummerDemand(periodId) {
  const [rows, setRows] = useState([])
  const reload = useCallback(() => getDemand(periodId).then(setRows).catch(() => {}), [periodId])

  useEffect(() => {
    if (!periodId) return
    reload()
    return watchDemand(reload)
  }, [periodId, reload])

  return { rows, reload }
}
