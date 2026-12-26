import { useLocation } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import ThemeToggle from '../components/ThemeToggle'
import NotificationBell from '../components/NotificationBell'
import Icon from '../components/Icon'
import { pageTitle } from './nav'
import { prettyPersonName } from '../shared/personName'
import { SEASON, SEASON_CLASS } from '../config/season'
import './TopBar.css'

const ROLE_LABEL = {
  student: 'Estudiante', secretary: 'Secretaría', teacher: 'Docente', admin: 'Administrador'
}

export default function TopBar({ onMenuClick }) {
  const { profile } = useAuth()
  const { pathname } = useLocation()

  const initials = (profile?.full_name ?? '')
    .split(' ').filter(Boolean).slice(0, 2)
    .map(w => w[0]?.toUpperCase()).join('')

  return (
    <header className="topbar">
      <button type="button" className="topbar__menu" onClick={onMenuClick} aria-label="Abrir menú">
        <Icon name="menu" size={22} />
      </button>

      <h1 className="topbar__title">{pageTitle(pathname, profile?.role)}</h1>

      <div className="topbar__right">
        {SEASON && <span className={`topbar__season ${SEASON_CLASS}`}>{SEASON.chip}</span>}
        <NotificationBell />
        <ThemeToggle />
        <div className="topbar__user">
          <span className="topbar__avatar" aria-hidden="true">{initials || '·'}</span>
          <span className="topbar__who">
            <span className="topbar__name">{prettyPersonName(profile?.full_name)}</span>
            <span className="topbar__role">{ROLE_LABEL[profile?.role] ?? profile?.role}</span>
          </span>
        </div>
      </div>
    </header>
  )
}
