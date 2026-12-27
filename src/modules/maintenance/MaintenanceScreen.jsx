import Button from '../../components/Button'
import Credit from '../../components/Credit'
import ThemeToggle from '../../components/ThemeToggle'
import { useMaintenance } from '../../context/MaintenanceContext'
import { signOut } from '../../services/auth.service'
import { NEGRITA_IMG, SEASON_CLASS } from '../../config/season'
import '../auth/auth.css'
import '../dashboard/dashboard.css'
import './maintenance.css'

/* Lo que ven estudiantes y secretaría durante el mantenimiento */
export default function MaintenanceScreen() {
  const { message } = useMaintenance()
  return (
    <div className="mscreen">
      <header className="mscreen__top">
        <div className="auth__brand"><span className="auth__logo">S</span><span>SICHA</span></div>
        <ThemeToggle />
      </header>
      <main className="mscreen__main">
        <section className={`dash__hero mscreen__card ${SEASON_CLASS}`}>
          <img src={NEGRITA_IMG} alt="" />
          <div>
            <h1>SICHA está en <span className="ai-text">mantenimiento</span></h1>
            <p>Estamos haciendo mejoras. Por ahora no se puede entrar ni hacer cambios. Lo que ya guardaste sigue igual.</p>
            {message && <p className="mscreen__msg">{message}</p>}
          </div>
        </section>
        <p className="mscreen__note">Esta página se abrirá sola cuando termine el mantenimiento.</p>
        <Button variant="ghost" onClick={() => signOut()}>Cerrar sesión</Button>
      </main>
      <Credit />
    </div>
  )
}
