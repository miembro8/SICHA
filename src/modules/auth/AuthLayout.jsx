import ThemeToggle from '../../components/ThemeToggle'
import Credit from '../../components/Credit'
import './auth.css'

/* Pantalla dividida: presentación a la izquierda, formulario a la derecha. */
export default function AuthLayout({ children }) {
  return (
    <div className="auth">
      <aside className="auth__hero">
        <div className="auth__brand">
          <span className="auth__logo">S</span>
          <span>SICHA</span>
        </div>
        <div className="auth__hero-body">
          <p className="auth__eyebrow">FIEECS · Universidad Nacional de Ingeniería</p>
          <h2 className="auth__headline">Coordinación horaria académica, <span className="serif-accent">en un solo lugar.</span></h2>
          <p className="auth__lead">
            Sondeo del ciclo de verano, horarios del ciclo regular y solicitudes de cambio,
            con la demanda de cada curso a la vista.
          </p>
          <ul className="auth__points">
            <li>Demanda de cursos en tiempo real</li>
            <li>Solicitudes de cambio con seguimiento</li>
            <li>Aprobaciones de docentes y autoridades</li>
          </ul>
        </div>
        <Credit className="auth__hero-credit" />
      </aside>

      <main className="auth__panel">
        <div className="auth__panel-top"><ThemeToggle /></div>
        <div className="auth__panel-body">{children}</div>
        <Credit className="auth__panel-credit" />
      </main>
    </div>
  )
}
