import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { getSession, onAuthChange } from '../services/auth.service'
import { getProfileByAuthId } from '../services/profiles.service'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession]   = useState(null)
  const [profile, setProfile]   = useState(null)
  const [loading, setLoading]   = useState(true)

  useEffect(() => {
    let mounted = true

    async function bootstrap() {
      try {
        const s = await getSession()
        if (!mounted) return
        setSession(s)
        if (s?.user) {
          const p = await getProfileByAuthId(s.user.id)
          if (mounted) setProfile(p)
        }
      } finally {
        if (mounted) setLoading(false)
      }
    }
    bootstrap()

    const sub = onAuthChange(async (s) => {
      setSession(s)
      if (s?.user) {
        try { setProfile(await getProfileByAuthId(s.user.id)) }
        catch { setProfile(null) }
      } else {
        setProfile(null)
      }
    })
    return () => { mounted = false; sub.data.subscription.unsubscribe() }
  }, [])

  const value = useMemo(() => ({
    session, profile, loading,
    role: profile?.role ?? null,
    isAuthenticated: !!session
  }), [session, profile, loading])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuthCtx() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuthCtx debe usarse dentro de AuthProvider')
  return ctx
}
