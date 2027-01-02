import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import Icon from '../../components/Icon'
import Fireworks from '../../components/Fireworks'
import { SEASON, SEASON_CLASS, NEGRITA_IMG } from '../../config/season'
import { getActiveSummerPeriod, getSurvey, getDemand } from '../../services/summer.service'
import { getActiveRegularPeriod, getMyChangeRequests } from '../../services/regular.service'
import { getRequestGroups, getSchedulePeriod, getScheduleBoard } from '../../services/secretary.service'
import { getMyData } from '../../services/myData.service'
import { listUsers } from '../../services/admin.service'
import { DEFAULT_SUMMER_COURSES } from '../student/summer/constants'
import MaintenanceCard from '../maintenance/MaintenanceCard'
import './dashboard.css'
import { prettyCourseName } from '../../shared/courseName'
import { greetingName } from '../../shared/personName'

const safe = p => p.then(v => v, () => null)

/* Cifras grandes según el rol. Cada una se carga por separado: si una falla, muestra «—». */
async function loadStats(role, profile) {
  if (role === 'student') {
    const [summer, regular] = await Promise.all([safe(getActiveSummerPeriod()), safe(getActiveRegularPeriod())])
    const [survey, requests] = await Promise.all([
      summer ? safe(getSurvey(profile.id, summer.id)) : null,
      regular ? safe(getMyChangeRequests(regular.id)) : null
    ])
    const mine = (survey?.survey_courses ?? []).filter(c => !c.withdrawn)
    return [
      { label: 'Cursos en tu sondeo de verano', value: summer ? `${mine.length}/${summer.max_courses_per_student ?? DEFAULT_SUMMER_COURSES}` : '—', hint: summer ? (mine.length ? 'Puedes revisarlos en Ciclo de verano' : 'Aún no eliges') : 'No hay sondeo activo' },
      { label: 'Solicitudes de cambio pendientes', value: requests ? requests.filter(r => r.status === 'pendiente' || r.status === 'en_revision').length : '—', hint: requests ? `${requests.length} en total` : '' }
    ]
  }
  if (role === 'secretary') {
    const period = await safe(getSchedulePeriod())
    const isSummer = period?.type === 'verano'
    const [board, groups] = period
      ? await Promise.all([safe(getScheduleBoard(period)), isSummer ? null : safe(getRequestGroups(period.id))]) : [null, null]
    // Verano: lo compartido ya es el horario definitivo
    const ready = board?.filter(r => r.stage === 'final' || (isSummer && r.stage === 'shared')).length
    const todo = board?.filter(r => ['empty', 'returned', 'left_out'].includes(r.stage)).length
    const top = groups?.length ? [...groups].sort((a, b) => b.demand_count - a.demand_count)[0] : null
    return [
      { label: isSummer ? 'Cursos con horario compartido' : 'Cursos con horario final', value: board ? `${ready}/${board.length}` : '—', hint: period?.name ?? 'No hay periodo activo' },
      !isSummer && { label: 'Pedidos de cambio pendientes', value: groups ? groups.reduce((a, g) => a + (g.demand_count ?? 0), 0) : '—', hint: top ? `El más pedido: ${prettyCourseName(top.course_name) || top.course_code} (${top.section_code})` : '' },
      { label: 'Cursos sin horario', value: board ? todo : '—', hint: todo ? 'Ármalos en «Armar horarios»' : '' }
    ].filter(Boolean)
  }
  if (role === 'admin') {
    const [users, summer, regular] = await Promise.all([safe(listUsers()), safe(getActiveSummerPeriod()), safe(getActiveRegularPeriod())])
    const [demand, groups] = await Promise.all([summer ? safe(getDemand(summer.id)) : null, regular ? safe(getRequestGroups(regular.id)) : null])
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
    { to: '/verano', icon: 'summer', title: 'Ciclo de verano', desc: 'Elige hasta 2 cursos y mira la demanda.' },
    { to: '/regular/horarios', icon: 'calendar', title: 'Arma tu horario', desc: 'Prueba combinaciones y detecta cruces.' },
    { to: '/regular/solicitudes', icon: 'swap', title: 'Pedir un cambio', desc: 'Propón otro día u hora para una sección.' }
  ],
  secretary: [
    { to: '/secretaria/horarios', icon: 'edit', title: 'Armar horarios', desc: 'Cursos abiertos, horario de cada docente y cruces.' },
    { to: '/secretaria/pedidos', icon: 'inbox', title: 'Pedidos de cambio', desc: 'Lo que piden los alumnos en el ciclo regular.' },
    { to: '/demanda-verano', icon: 'chart', title: 'Demanda de verano', desc: 'Cuántos alumnos piden cada curso.' }
  ],
  admin: [
    { to: '/admin/verano', icon: 'chart', title: 'Demanda de verano', desc: 'Gráficos, mínimos y cursos que se abren.' },
    { to: '/admin/usuarios', icon: 'users', title: 'Usuarios y roles', desc: 'Consulta las cuentas y da acceso a la secretaría.' },
    { to: '/admin/periodos', icon: 'layers', title: 'Periodos', desc: 'Cambia etapas y publica horarios.' }
  ],
}

export default function Dashboard() {
  const { profile, role } = useAuth()
  const [stats, setStats] = useState(null)
  const [mustCheck, setMustCheck] = useState(false)   // todavía no revisó su nombre y su escuela

  useEffect(() => {
    if (!profile) return
    loadStats(role, profile).then(setStats, () => setStats([]))
    if (role === 'student') getMyData().then(d => setMustCheck(Boolean(d) && !d.checked_at && !d.report && !d.is_closed), () => {})
  }, [role, profile?.id])

  const first = greetingName(profile)
  const todayRaw = new Date().toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })
  const today = todayRaw.charAt(0).toUpperCase() + todayRaw.slice(1)

  return (
    <div className="dash">
      <section className={`dash__hero ${SEASON_CLASS}`}>
        <Fireworks />
        <div>
          <p className="dash__date">{today}</p>
          <h2 className="dash__hello">Hola{first && `, ${first}`}. <span className="ai-text">Esto es lo importante hoy.</span></h2>
          {SEASON && <p className="dash__season">{SEASON.dashboard}</p>}
        </div>
        {SEASON && <img className="dash__mascot" src={NEGRITA_IMG} alt="" />}
      </section>

      {role === 'admin' && <MaintenanceCard />}
      {mustCheck && (
        <div className="alert alert--info">
          <span><strong>Revisa tus datos.</strong> Mira si tus nombres, tus apellidos y tu escuela están bien: esta información será útil más adelante. <Link to="/mis-datos" style={{ fontWeight: 600, textDecoration: 'underline' }}>Revisar mis datos</Link></span>
        </div>
      )}

      <section className="dash__stats">
        {(stats ?? Array(role === 'student' ? 2 : 3).fill({})).map((s, i) => (
          <div key={i} className={`dash__stat ${stats ? '' : 'is-loading'}`}>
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

    </div>
  )
}
