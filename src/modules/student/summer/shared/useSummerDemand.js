import { useCallback, useEffect, useId, useState } from 'react'
import { getDemand } from '../../../../services/summer.service'
import { watchDemand } from './liveDemand'

/* Demanda del verano en vivo: alumnos por curso (total, sí o sí, opcional) y precio estimado.
   `reload` la trae al momento (por ejemplo, tras guardar el propio voto).
   `schoolId`: cuenta solo a los alumnos de esa escuela (el precio sigue siendo el del curso completo). */
export function useSummerDemand(periodId, schoolId = null) {
  const [rows, setRows] = useState([])
  const id = useId()
  const reload = useCallback(() => getDemand(periodId, schoolId).then(setRows).catch(() => {}), [periodId, schoolId])

  useEffect(() => {
    if (!periodId) return
    reload()
    return watchDemand(`summer-live-${periodId}-${id}`, periodId, reload)
  }, [periodId, reload, id])

  return { rows, reload }
}
