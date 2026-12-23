import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { getMyOfferings, getMyProposals, getTeacherPeriod } from '../../services/teacher.service'
import { useAuth } from '../../hooks/useAuth'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import './teacher.css'

export default function TeacherHome() {
  const { profile } = useAuth()
  const [period, setPeriod] = useState(null)
  const [offerings, setOfferings] = useState([])
  const [proposals, setProposals] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!profile?.id) return
    ;(async () => {
      try {
        const per = await getTeacherPeriod()
        setPeriod(per)
        if (!per) return
        const [o, p] = await Promise.all([
          getMyOfferings(per.id, profile.id),
          getMyProposals(per.id, profile.id)
        ])
        setOfferings(o)
        setProposals(p)
      } catch (e) { setError(e.message) }
      finally { setBusy(false) }
    })()
  }, [profile?.id])

  if (busy) return <Spinner />
  if (!period) return <EmptyState icon="📅" title="No hay periodo activo" />
  if (error) return <div className="alert alert--error">{error}</div>

  // Las cifras y la lista de cursos están en «Panel»; aquí cada página abre directo en lo suyo.
  return (
    <div className="teacher">
      <Outlet context={{ period, profile, offerings, proposals }} />
    </div>
  )
}
