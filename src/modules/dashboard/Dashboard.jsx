import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import Icon from '../../components/Icon'
import { CHRISTMAS, NEGRITA_IMG } from '../../config/season'
import { getActiveSummerPeriod, getSurvey, getDemand } from '../../services/summer.service'
import { getActiveRegularPeriod, getMyChangeRequests, getMyDebtStatus } from '../../services/regular.service'
import { getMySuggestionGroups, getTeacherPeriod, getMyOfferings } from '../../services/teacher.service'
import { listUsers } from '../../services/admin.service'
import './dashboard.css'
import { prettyCourseName } from '../../shared/courseName'
import CourseTitle from '../../components/CourseTitle'

const safe = p => p.then(v => v, () => null)

/* Cifras grandes según el rol. Cada una se carga por separado: si una falla, muestra «—». */
async function loadStats(role, profile) {
  if (role === 'student') {
    const [summer, regular, debt] = await Promise.all([safe(getActiveSummerPeriod()), safe(getActiveRegularPeriod()), safe(getMyDebtStatus())])
    const [survey, requests, demand] = await Promise.all([
      summer ? safe(getSurvey(profile.id, summer.id)) : null,
      regular ? safe(getMyChangeRequests(regular.id)) : null,
      summer ? safe(getDemand(summer.id)) : null
    ])
    const mine = survey?.survey_courses ?? []
    const myDemand = mine.map(c => demand?.find(d => d.course_id === c.course_id)).filter(Boolean)
    return [
      { label: 'Cursos en tu sondeo de verano', value: summer ? `${mine.length}/2` : '—', hint: summer ? (myDemand.some(d => d.is_low) ? 'Alguno aún no llega al mínimo' : mine.length ? 'Tus cursos van bien' : 'Aún no eliges') : 'No hay sondeo activo' },
      { label: 'Solicitudes de cambio pendientes', value: requests ? requests.filter(r => r.status === 'pendiente' || r.status === 'en_revision').length : '—', hint: requests ? `${requests.length} en total` : '' },
      { label: 'Deudas', value: debt ? (debt.is_debtor ? 'Sí' : 'No') : '—', hint: debt?.is_debtor ? 'Revisa «Mis deudas»' : 'Estás al día', tone: debt?.is_debtor ? 'warn' : 'ok' }
    ]
  }
  if (role === 'teacher') {
    const period = await safe(getTeacherPeriod())
    const [groups, offerings] = period ? await Promise.all([safe(getMySuggestionGroups(period.id, profile.id)), safe(getMyOfferings(period.id, profile.id))]) : [null, null]
    const top = groups?.length ? [...groups].sort((a, b) => b.demand_count - a.demand_count)[0] : null
    return [
      { label: 'Pedidos de cambio pendientes', value: groups ? groups.reduce((a, g) => a + (g.demand_count ?? 0), 0) : '—', hint: groups ? `${groups.length} cambio(s) distintos` : '' },
      { label: 'Cambio más pedido', value: top ? top.demand_count : '—', hint: top ? `${prettyCourseName(top.course_name) || top.course_code} (${top.section_code}): ${top.from_day ? `${top.from_day} ${top.from_start} → ` : ''}${top.proposed_day ?? 'otro'} ${top.proposed_start ?? ''}` : 'Sin pedidos' },
      { label: 'Secciones a tu cargo', value: offerings ? offerings.reduce((a, o) => a + o.sections.length, 0) : '—', hint: period?.name ?? '' }
    ]
  }
  if (role === 'admin') {
    const [users, summer, regular] = await Promise.all([safe(listUsers()), safe(getActiveSummerPeriod()), safe(getActiveRegularPeriod())])
    const [demand, groups] = await Promise.all([summer ? safe(getDemand(summer.id)) : null, regular ? safe(getMySuggestionGroups(regular.id, null)) : null])
    return [
      { label: 'Usuarios registrados', value: users ? users.length : '—', hint: users ? `${users.filter(u => u.role === 'student').length} estudiantes` : '' },
      { label: 'Cursos de verano que alcanzan el mínimo', value: demand ? demand.filter(d => !d.is_low).length : '—', hint: demand ? `de ${demand.length} con demanda` : 'No hay sondeo activo' },
      { label: 'Pedidos de cambio pendientes', value: groups ? groups.reduce((a, g) => a + (g.demand_count ?? 0), 0) : '—', hint: regular?.name ?? '' }
    ]
  }
  return []
}

const LINKS = {
  student: [
    { to: '/verano', icon: 'summer', title: 'Ciclo de verano', desc: 'Elige hasta 2 cursos y mira la demanda en vivo.' },
    { to: '/regular/horarios', icon: 'calendar', title: 'Arma tu horario', desc: 'Prueba combinaciones y detecta cruces.' },
    { to: '/regular/solicitudes', icon: 'swap', title: 'Pedir un cambio', desc: 'Propón otro día u hora para una sección.' },
    { to: '/examenes', icon: 'file', title: 'Banco de exámenes', desc: 'Exámenes anteriores por curso.' }
  ],
  teacher: [
    { to: '/docente/solicitudes', icon: 'inbox', title: 'Ver solicitudes', desc: 'Pedidos de tus alumnos, agrupados.' },
    { to: '/docente/horario', icon: 'edit', title: 'Mi propuesta', desc: 'Ajusta tu horario con alertas de choque.' },
    { to: '/docente/propuestas', icon: 'clock', title: 'Historial', desc: 'Estado de tus propuestas enviadas.' }
  ],
  admin: [
    { to: '/admin/verano', icon: 'chart', title: 'Demanda de verano', desc: 'Gráficos, mínimos y cursos que se abren.' },
    { to: '/admin/solicitudes', icon: 'swap', title: 'Solicitudes de cambio', desc: 'Mapa de calor y pedidos agrupados.' },
    { to: '/admin/usuarios', icon: 'users', title: 'Usuarios y roles', desc: 'Asigna docentes y administradores.' },
    { to: '/admin/periodos', icon: 'layers', title: 'Periodos', desc: 'Cambia etapas y publica horarios.' }
  ],
}

/* Docente: sus cursos del periodo activo */
function TeacherCourses({ profile }) {
  const [state, setState] = useState(null)
  useEffect(() => {
    if (!profile?.id) return
    ;(async () => {
      const period = await safe(getTeacherPeriod())
      const offerings = period ? await safe(getMyOfferings(period.id, profile.id)) : null
      setState({ period, offerings: offerings ?? [] })
    })()
  }, [profile?.id])
  if (!state) return null
  return (
    <>
      <h3 className="dash__section">Mis cursos{state.period ? ` · ${state.period.name}` : ''}</h3>
      {state.offerings.length === 0 ? (
        <p className="u-muted">
          Aún no tienes cursos en este periodo. Entra a «Mi propuesta»: SICHA copia tus cursos y tu horario del ciclo
          anterior. Si no aparecen, pide al administrador que vincule tu nombre.
        </p>
      ) : (
        <div className="dash__courses">
          {state.offerings.map(o => (
            <div key={o.offering_id} className="dash__course">
              <CourseTitle name={o.course_name} code={o.course_code} />
              <span className="u-muted" style={{ fontSize: 13 }}>
                {o.cycle ? `Ciclo ${o.cycle} · ` : ''}{o.sections.length} {o.sections.length === 1 ? 'sección' : 'secciones'}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

export default function Dashboard() {
  const { profile, role } = useAuth()
  const [stats, setStats] = useState(null)

  useEffect(() => {
    if (!profile) return
    loadStats(role, profile).then(setStats, () => setStats([]))
  }, [role, profile?.id])

  const first = (profile?.full_name ?? '').split(' ')[0]
  const todayRaw = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
  const today = todayRaw.charAt(0).toUpperCase() + todayRaw.slice(1)

  return (
    <div className="dash">
      <section className={`dash__hero ${CHRISTMAS ? 'is-xmas' : ''}`}>
        <div>
          <p className="dash__date">{today}</p>
          <h2 className="dash__hello">Hola, {first || 'bienvenido'}. <span className="ai-text">Esto es lo importante hoy.</span></h2>
          {CHRISTMAS && <p className="dash__season">🎄 ¡Felices fiestas! Negrita te acompaña esta temporada.</p>}
        </div>
        {CHRISTMAS && <img className="dash__mascot" src={NEGRITA_IMG} alt="" />}
      </section>

      <section className="dash__stats">
        {(stats ?? [{}, {}, {}]).map((s, i) => (
          <div key={i} className={`dash__stat ${s.tone ? `is-${s.tone}` : ''} ${stats ? '' : 'is-loading'}`}>
            <span className="dash__stat-value">{stats ? s.value : '·'}</span>
            <span className="dash__stat-label">{s.label ?? 'Cargando…'}</span>
            {s.hint && <span className="dash__stat-hint">{s.hint}</span>}
          </div>
        ))}
      </section>

      <h3 className="dash__section">Accesos rápidos</h3>
      <section className="dash__links">
        {(LINKS[role] ?? []).map(l => (
          <Link key={l.to} to={l.to} className="dash__link">
            <span className="dash__link-icon"><Icon name={l.icon} size={22} /></span>
            <span className="dash__link-title">{l.title}</span>
            <span className="dash__link-desc">{l.desc}</span>
            <span className="dash__link-go">Abrir →</span>
          </Link>
        ))}
      </section>

      {role === 'teacher' && <TeacherCourses profile={profile} />}
    </div>
  )
}
