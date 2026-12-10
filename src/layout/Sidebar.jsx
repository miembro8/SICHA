import { NavLink } from 'react-router-dom'
import { useRole } from '../hooks/useRole'
import './Sidebar.css'

const NAV = {
  student: [
    { to: '/',               label: 'Inicio',            end: true },
    { to: '/examenes',       label: 'Banco de exámenes' },
    { to: '/negrita',        label: 'Negrita' },
    { to: '/verano',         label: 'Ciclo verano' },
    { to: '/regular',        label: 'Ciclo regular' },
    { to: '/regular/solicitudes', label: 'Pedir cambio de horario' },
    { to: '/regular/deudas', label: 'Mis deudas' }
  ],
  teacher: [
    { to: '/',                    label: 'Inicio', end: true },
    { to: '/docente/solicitudes', label: 'Solicitudes' },
    { to: '/docente/horario',     label: 'Mi propuesta' },
    { to: '/docente/propuestas',  label: 'Historial' }
  ],
  dept_head: [
    { to: '/',                label: 'Inicio', end: true },
    { to: '/jefe/propuestas', label: 'Propuestas pendientes' }
  ],
  director: [
    { to: '/',                    label: 'Inicio', end: true },
    { to: '/director/propuestas', label: 'Propuestas pendientes' }
  ],
  dean: [
    { to: '/',                  label: 'Inicio', end: true },
    { to: '/decano/propuestas', label: 'Aprobación final' }
  ],
  admin: [
    { to: '/',                  label: 'Inicio', end: true },
    { to: '/admin/usuarios',    label: 'Usuarios y roles' },
    { to: '/admin/periodos',    label: 'Periodos y publicación' },
    { to: '/admin/verano',      label: 'Verano: demanda y cursos' },
    { to: '/admin/propuestas',  label: 'Propuestas de horario' },
    { to: '/admin/solicitudes', label: 'Solicitudes de cambio' }
  ]
}

export default function Sidebar({ isOpen, onClose }) {
  const { role } = useRole()
  const items = NAV[role] ?? []

  return (
    <aside className={`sidebar ${isOpen ? 'is-open' : ''}`}>
      <div className="sidebar__brand">
        <div className="sidebar__logo">UNI</div>
        <div className="sidebar__brand-text">
          <strong>Académica</strong>
          <span>Plataforma</span>
        </div>
        <button
          type="button"
          className="sidebar__close"
          onClick={onClose}
          aria-label="Cerrar menú"
        >
          ×
        </button>
      </div>

      <nav className="sidebar__nav">
        {items.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onClose}
            className={({ isActive }) =>
              'sidebar__link' + (isActive ? ' is-active' : '')
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  )
}
