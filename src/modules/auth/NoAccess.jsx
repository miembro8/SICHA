import Button from '../../components/Button'
import EmptyState from '../../components/EmptyState'
import { signOut } from '../../services/auth.service'

/* Cuentas de docente que entraron antes del 26 dic: ya no usan SICHA */
export default function NoAccess() {
  return (
    <main style={{ maxWidth: 520, margin: '15vh auto 0', padding: 16, textAlign: 'center' }}>
      <EmptyState icon="🗓️" title="Los docentes ya no necesitan entrar a SICHA"
        description="Envía a la secretaría los días y horas que tienes disponibles. Ella arma el horario de tus cursos." />
      <Button variant="primary" onClick={() => signOut()}>Cerrar sesión</Button>
    </main>
  )
}
