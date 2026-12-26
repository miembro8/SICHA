import { Link } from 'react-router-dom'
import ThemeToggle from '../../components/ThemeToggle'
import Credit from '../../components/Credit'
import './legal.css'

/* Marco de las páginas públicas: se ven sin iniciar sesión */
export default function LegalPage({ title, updated, children }) {
  return (
    <div className="legal">
      <header className="legal__top">
        <Link to="/login" className="legal__brand">SICHA</Link>
        <ThemeToggle />
      </header>
      <main>
        <h1>{title}</h1>
        <p className="legal__date">Actualizado el {updated}</p>
        {children}
      </main>
      <p className="legal__links"><Link to="/privacidad">Privacidad</Link> · <Link to="/condiciones">Condiciones de uso</Link></p>
      <Credit />
    </div>
  )
}
