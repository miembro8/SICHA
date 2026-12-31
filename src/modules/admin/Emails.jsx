import { useRef, useState } from 'react'
import Button from '../../components/Button'

/* Correos de quienes siguen, separados por comas para pegarlos de una vez en Google Forms */
export default function Emails({ students }) {
  const [copied, setCopied] = useState(false)
  const boxRef = useRef(null)
  const text = students.map(r => r.email).join(', ')
  async function copy() {
    try { await navigator.clipboard.writeText(text) } catch { boxRef.current.select(); document.execCommand('copy') }
    setCopied(true)
  }
  return (
    <div className="pay-emails">
      <textarea ref={boxRef} className="form-input" aria-label="Correos con acceso al formulario" readOnly rows={4} value={text} />
      <div className="pay-emails__copy">
        <Button size="sm" onClick={copy}>{students.length === 1 ? 'Copiar el correo' : `Copiar los ${students.length} correos`}</Button>
        <span role="status" className="admin__muted">{copied && '✓ Copiados'}</span>
      </div>
    </div>
  )
}
