import { useRef, useState } from 'react'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'

function CopyBox({ text, label, button, done, rows = 4 }) {
  const [copied, setCopied] = useState(null)      // el texto copiado: si la lista cambia, hay que copiarla otra vez
  const boxRef = useRef(null)
  async function copy() {
    try { await navigator.clipboard.writeText(text) } catch { boxRef.current.select(); document.execCommand('copy') }
    setCopied(text)
  }
  return (
    <div className="pay-emails">
      <textarea ref={boxRef} className="form-input" aria-label={label} readOnly rows={rows} value={text} />
      <div className="pay-emails__copy">
        <Button size="sm" onClick={copy}>{button}</Button>
        <span role="status" className="admin__muted">{copied === text && done}</span>
      </div>
    </div>
  )
}

/* Correos separados por comas, para pegarlos de una vez en Google Forms */
export default function Emails({ students }) {
  return <CopyBox text={students.map(r => r.email).join(', ')} label="Correos con acceso al formulario" done="✓ Copiados"
    button={students.length === 1 ? 'Copiar el correo' : `Copiar los ${students.length} correos`} />
}

/* Código y nombre, un alumno por línea, para avisarles por WhatsApp */
export function NameList({ students }) {
  return <CopyBox text={students.map(s => `${s.student_code} - ${prettyPersonName(s.student_name)}`).join('\n')} label="Código y nombre de cada alumno" done="✓ Copiada"
    button={students.length === 1 ? 'Copiar código y nombre' : `Copiar lista de ${students.length} alumnos`} rows={Math.min(students.length + 1, 8)} />
}
