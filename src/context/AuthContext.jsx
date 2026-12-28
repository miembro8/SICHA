import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { getSession, onAuthChange } from '../services/auth.service'
import { getProfileByAuthId } from '../services/profiles.service'

const AuthContext = createContext(null)
const SESSION_TIMEOUT_MS = 30_000

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined)   // undefined: todavía no se sabe
  const [profile, setProfile] = useState(null)
  const [failed, setFailed]   = useState(false)       // no se pudo leer la sesión o el perfil
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let mounted = true
    const giveUp = setTimeout(() => setFailed(true), SESSION_TIMEOUT_MS)
    const known = s => { if (mounted) { clearTimeout(giveUp); setSession(s ?? null) } }

    getSession().then(known, () => { if (mounted) setFailed(true) })
    // Aquí solo se guarda la sesión. Consultar la base dentro de este aviso puede dejar la página
    // esperando para siempre, y el aviso llega cada vez que se vuelve a la pestaña.
    const sub = onAuthChange(known)
    return () => { mounted = false; clearTimeout(giveUp); sub.data.subscription.unsubscribe() }
  }, [])

  // El perfil se pide una sola vez por persona
  const userId = session?.user?.id
  useEffect(() => {
    if (!userId) { setProfile(null); return }
    let mounted = true
    setFailed(false)
    getProfileByAuthId(userId).then(
      p => { if (mounted) setProfile(p) },
      () => { if (mounted) setFailed(true) }
    )
    return () => { mounted = false }
  }, [userId, attempt])

  const retry = useCallback(() => {
    if (userId) { setFailed(false); setAttempt(n => n + 1) }
    else window.location.reload()
  }, [userId])

  const value = useMemo(() => {
    const mine = profile && profile.id === userId ? profile : null
    const waiting = session === undefined || (!!userId && !mine)
    return {
      session: session ?? null, profile: mine,
      loading: waiting && !failed,
      loadFailed: waiting && failed,
      retry,
      role: mine?.role ?? null,
      isAuthenticated: !!session
    }
  }, [session, userId, profile, failed, retry])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuthCtx() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuthCtx debe usarse dentro de AuthProvider')
  return ctx
}
