import { NavLink } from 'react-router-dom'
import { useRole } from '../hooks/useRole'
import { signOut } from '../services/auth.service'
import Icon from '../components/Icon'
import { NAV } from './nav'
import './Sidebar.css'

export default function Sidebar({ isOpen, onClose }) {
  const { role } = useRole()
  const groups = NAV[role] ?? []

  return (
    <aside className={`sidebar ${isOpen ? 'is-open' : ''}`}>
      <div className="sidebar__brand">
        <div className="sidebar__logo">S</div>
        <div className="sidebar__brand-text">
          <strong>SICHA</strong>
          <span>FIEECS · UNI</span>
        </div>
        <button type="button" className="sidebar__close" onClick={onClose} aria-label="Cerrar menú">
          <Icon name="close" />
        </button>
      </div>

      <nav className="sidebar__nav">
        {groups.map(g => (
          <div key={g.title} className="sidebar__group">
            <div className="sidebar__group-title">{g.title}</div>
            {g.items.map(item => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onClose}
                className={({ isActive }) => 'sidebar__link' + (isActive ? ' is-active' : '')}
              >
                {item.img
                  ? <img className="sidebar__img" src={item.img} alt="" />
                  : <Icon name={item.icon} />}
                <span>{item.label}</span>
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar__foot">
        <NavLink to="/contrasena" onClick={onClose} className="sidebar__link">
          <Icon name="key" />
          <span>Cambiar contraseña</span>
        </NavLink>
        <button type="button" className="sidebar__link sidebar__logout" onClick={() => signOut()}>
          <Icon name="logout" />
          <span>Cerrar sesión</span>
        </button>
      </div>
    </aside>
  )
}
