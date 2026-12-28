import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { useAuthCtx } from './AuthContext'
import { getMaintenance } from '../services/maintenance.service'

const MaintenanceContext = createContext(null)
const EVERY_MS = 180_000

/* Se consulta cada 3 minutos con la pestaña visible (y al volver, si ya tocaba), no por Realtime (igual que la campanita). */
export function MaintenanceProvider({ children }) {
  const { session } = useAuthCtx()
  const userId = session?.user?.id
  const [state, setState] = useState(null)   // null: todavía no se sabe

  const refresh = useCallback(async () => {
    try { setState(await getMaintenance()) }
    // Sin respuesta se deja como estaba; aunque la página abra, la base igual rechaza los cambios
    catch { setState(s => s ?? { is_on: false }) }
  }, [])

  useEffect(() => {
    if (!userId) { setState(null); return }
    let last = Date.now()
    refresh()
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < EVERY_MS - 1_000) return
      last = Date.now()
      refresh()
    }
    const timer = setInterval(check, EVERY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [userId, refresh])

  const value = useMemo(() => ({
    known: state !== null,
    isOn: !!state?.is_on, message: state?.message ?? null, startedAt: state?.started_at ?? null,
    refresh
  }), [state, refresh])

  return <MaintenanceContext.Provider value={value}>{children}</MaintenanceContext.Provider>
}

export const useMaintenance = () => useContext(MaintenanceContext)
