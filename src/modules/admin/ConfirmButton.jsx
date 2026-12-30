import { useState } from 'react'
import Button from '../../components/Button'

/* Botón que pide confirmar antes de avanzar, porque avisa a otras personas */
export default function ConfirmButton({ label, yes = 'Sí, continuar', ask, variant = 'primary', disabled, onConfirm, children }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <Button variant={variant} disabled={disabled} onClick={() => setAsking(true)}>{label}</Button>
  return (
    <div className="stage-confirm" role="group" aria-label={label}>
      <strong>{label}</strong>
      {ask && <p>{ask}</p>}
      {children}
      <div className="stage-confirm__actions">
        <Button variant="primary" disabled={disabled} onClick={() => { setAsking(false); onConfirm() }}>{yes}</Button>
        <Button variant="ghost" onClick={() => setAsking(false)}>Cancelar</Button>
      </div>
    </div>
  )
}
