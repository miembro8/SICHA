import { useEffect, useState } from 'react'
import { Outlet, NavLink } from 'react-router-dom'
import { getMyOfferings, getMyProposals, getTeacherPeriod } from '../../services/teacher.service'
import { useAuth } from '../../hooks/useAuth'
import Card from '../../components/Card'
import Button from '../../components/Button'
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
  if (!period) return <EmptyState icon="📅" title="No hay ciclo regular activo" description="Las solicitudes de cambio y las propuestas de horario son solo del ciclo regular. En verano el horario se arma desde cero." />
  if (error) return <div className="alert alert--error">{error}</div>

  const sectionsTotal = offerings.reduce((n, o) => n + (o.sections?.length ?? 0), 0)

  return (
    <div className="teacher">
      <div className="teacher__tabs">
        <NavLink to="/docente" end className={({ isActive }) =>
          'teacher__tab' + (isActive ? ' is-active' : '')}>Resumen</NavLink>
        <NavLink to="/docente/solicitudes" className={({ isActive }) =>
          'teacher__tab' + (isActive ? ' is-active' : '')}>Solicitudes</NavLink>
        <NavLink to="/docente/horario" className={({ isActive }) =>
          'teacher__tab' + (isActive ? ' is-active' : '')}>Mi propuesta</NavLink>
        <NavLink to="/docente/propuestas" className={({ isActive }) =>
          'teacher__tab' + (isActive ? ' is-active' : '')}>Historial</NavLink>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16 }}>
        <Card title="Mis cursos">
          <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--c-primary)' }}>
            {offerings.length}
          </div>
          <div className="u-muted" style={{ fontSize: 13 }}>
            curso(s) en {period.name}
          </div>
        </Card>
        <Card title="Secciones asignadas">
          <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--c-primary)' }}>
            {sectionsTotal}
          </div>
          <div className="u-muted" style={{ fontSize: 13 }}>
            secciones a mi cargo
          </div>
        </Card>
        <Card title="Propuestas">
          <div style={{ fontSize: 32, fontWeight: 700, color: 'var(--c-primary)' }}>
            {proposals.length}
          </div>
          <div className="u-muted" style={{ fontSize: 13 }}>
            {proposals.filter(p => p.status === 'draft').length} en borrador
          </div>
        </Card>
      </div>

      <Card title="Mis cursos del periodo">
        {offerings.length === 0 ? (
          <EmptyState icon="📚" title="Sin cursos asignados en este periodo"
            description="Si dictaste en el ciclo anterior, entra a «Mi propuesta»: SICHA copiará tus cursos y tu horario para que solo cambies lo necesario. Si no aparecen, pide al administrador que vincule tu nombre." />
        ) : (
          offerings.map(o => (
            <div key={o.offering_id} className="prop-card">
              <div className="prop-card__info">
                <div className="prop-card__title">
                  {o.course_code} — {o.course_name}
                </div>
                <div className="prop-card__meta">
                  {o.cycle ? `Ciclo ${o.cycle} · ` : ''}
                  {' '}{o.sections.length} sección(es)
                </div>
              </div>
              <div className="prop-card__actions">
                <NavLink to="/docente/horario">
                  <Button variant="ghost" size="sm">Ver propuesta</Button>
                </NavLink>
              </div>
            </div>
          ))
        )}
      </Card>

      <Outlet context={{ period, profile, offerings, proposals }} />
    </div>
  )
}
