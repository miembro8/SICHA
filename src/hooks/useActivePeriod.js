import { useEffect, useState } from 'react'
import { supabase } from '../services/supabase'

let cache = null

export function useActivePeriod() {
  const [period, setPeriod]   = useState(cache)
  const [loading, setLoading] = useState(!cache)

  useEffect(() => {
    if (cache) return
    let mounted = true
    ;(async () => {
      try {
        const { data } = await supabase
          .from('academic_periods')
          .select('*')
          .eq('is_active', true)
          .maybeSingle()
        if (mounted) { cache = data; setPeriod(data) }
      } finally {
        if (mounted) setLoading(false)
      }
    })()
    return () => { mounted = false }
  }, [])

  return { period, loading }
}
