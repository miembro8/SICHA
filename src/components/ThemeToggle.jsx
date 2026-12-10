import { useTheme } from '../hooks/useTheme'
import Icon from './Icon'
import './ThemeToggle.css'

export default function ThemeToggle({ showLabel = true }) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  const label = dark ? 'Modo claro' : 'Modo oscuro'
  return (
    <button type="button" className="theme-toggle" onClick={toggle} title={label} aria-label={label}>
      <Icon name={dark ? 'sun' : 'moon'} size={18} />
      {showLabel && <span className="theme-toggle__label">{label}</span>}
    </button>
  )
}
