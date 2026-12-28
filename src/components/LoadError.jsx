import Button from './Button'
import { BUSY_MESSAGE } from '../services/busyFetch'

/* La página no pudo cargar: se dice por qué y se deja reintentar, en lugar de quedarse en «Cargando…». */
export default function LoadError({ message = BUSY_MESSAGE, onRetry }) {
  return (
    <div role="alert" style={{ padding: 40, maxWidth: 520 }}>
      <p style={{ marginTop: 0 }}><strong>No se pudo cargar la página.</strong></p>
      <p>{message}</p>
      <p className="u-muted">Lo que ya guardaste no se pierde.</p>
      <Button type="button" onClick={onRetry ?? (() => window.location.reload())}>Reintentar</Button>
    </div>
  )
}
