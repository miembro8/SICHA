import { useAuth } from '../hooks/useAuth'
import { useMaintenance } from '../context/MaintenanceContext'
import MaintenanceScreen from '../modules/maintenance/MaintenanceScreen'

/* Durante el mantenimiento solo entra el admin. Al terminar, la página se vuelve a cargar con datos frescos. */
export function MaintenanceGate({ children }) {
  const { role } = useAuth()
  const { known, isOn } = useMaintenance()
  if (role === 'admin') return children
  if (!known) return <div style={{ padding: 40 }}>Cargando…</div>
  if (isOn) return <MaintenanceScreen />
  return children
}
