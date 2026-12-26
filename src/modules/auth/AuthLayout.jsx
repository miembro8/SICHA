import ThemeToggle from '../../components/ThemeToggle'
import Credit from '../../components/Credit'
import SeasonEffects from '../../components/SeasonEffects'
import Fireworks from '../../components/Fireworks'
import { SEASON, NEGRITA_IMG } from '../../config/season'
import './auth.css'

/* Formulario a la izquierda; panel negro con anillo de luz a la derecha. */
export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <SeasonEffects />
      <main className="auth__panel">
        <div className="auth__panel-top">
          <div className="auth__brand">
            <span className="auth__logo">S</span>
            <span>SICHA</span>
          </div>
          <ThemeToggle />
        </div>
        <div className="auth__panel-body">{children}</div>
        <Credit className="auth__panel-credit" />
      </main>

      <aside className="auth__hero">
        <div className="auth__photo" aria-hidden="true" />
        <div className="auth__ring" aria-hidden="true" />
        <Fireworks />
        {SEASON && <img className="auth__mascot" src={NEGRITA_IMG} alt={SEASON.imgAlt} />}
        <div className="auth__hero-body">
          <p className="auth__eyebrow">FIEECS · Universidad Nacional de Ingeniería</p>
          <h2 className="auth__headline">
            Coordinación horaria, <span className="ai-text">en un solo lugar.</span>
          </h2>
          <p className="auth__lead">
            Sondeo de verano, horarios del ciclo regular y solicitudes de cambio,
            con la demanda de cada curso a la vista.
          </p>
          {SEASON && <p className="auth__season">{SEASON.login}</p>}
        </div>
        <Credit className="auth__hero-credit" />
      </aside>
    </div>
  )
}
