import { useState } from 'react'
import Button from '../../components/Button'
import Icon from '../../components/Icon'
import { useMaintenance } from '../../context/MaintenanceContext'
import { shortDate } from '../admin/localDate'
import StartDialog from './StartDialog'
import ResumeDialog from './ResumeDialog'
import './maintenance.css'

export default function MaintenanceCard() {
  const { known, isOn, message, startedAt } = useMaintenance()
  const [open, setOpen] = useState(false)
  if (!known) return null
  const close = () => setOpen(false)

  return (
    <section className={`mant ${isOn ? 'is-paused' : ''}`}>
      <span className="mant__icon"><Icon name={isOn ? 'pause' : 'check'} size={22} /></span>
      <div className="mant__text">
        <strong>{isOn ? 'SICHA está en mantenimiento' : 'SICHA está abierta'}</strong>
        <span>{isOn
          ? `Desde el ${shortDate(startedAt)}. Estudiantes y secretaría no pueden entrar ni cambiar nada. Tú sí.`
          : 'Estudiantes y secretaría pueden entrar y hacer cambios.'}</span>
        {isOn && message && <span>Mensaje que ven: «{message}»</span>}
      </div>
      <Button variant={isOn ? 'primary' : 'ghost'} onClick={() => setOpen(true)}>
        {isOn ? 'Reanudar SICHA' : 'Poner en mantenimiento'}
      </Button>
      {open && (isOn ? <ResumeDialog onClose={close} /> : <StartDialog onClose={close} />)}
    </section>
  )
}
