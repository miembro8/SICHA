import { useAuth } from '../hooks/useAuth'
import { signOut } from '../services/auth.service'
import './TopBar.css'

export default function TopBar({ onMenuClick }) {
  const { profile } = useAuth()

  // Iniciales para móvil (ej: "Adrian Rios" → "AR")
  const initials = (profile?.full_name ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase())
    .join('')

  return (
    <header className="topbar">
      <button
        type="button"
        className="topbar__menu"
        onClick={onMenuClick}
        aria-label="Abrir menú"
      >
        ☰
      </button>

      <div className="topbar__title">Plataforma Académica UNI</div>

      <div className="topbar__user">
        <span className="topbar__name">{profile?.full_name}</span>
        <span className="topbar__initials" aria-hidden="true">{initials}</span>
        <span className="topbar__role">{profile?.role}</span>
        <button className="topbar__logout" onClick={() => signOut()}>
          Salir
        </button>
      </div>
    </header>
  )
}
