import { Link } from 'react-router-dom'
import { useMaintenance } from '../../context/MaintenanceContext'
import './maintenance.css'

/* Franja en todas las páginas del admin, para no olvidar reanudar (los demás no llegan a ver el marco) */
export default function MaintenanceBar() {
  const { isOn } = useMaintenance()
  if (!isOn) return null
  return (
    <div className="mant-bar" role="status">
      En mantenimiento: solo tú puedes hacer cambios. <Link to="/panel">Reanudar</Link>
    </div>
  )
}
