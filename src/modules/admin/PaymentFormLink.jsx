import { useState } from 'react'
import Button from '../../components/Button'

const isFormUrl = url => /^https:\/\/(forms\.gle|docs\.google\.com\/forms)\/\S+$/.test(url)
// El enlace con el que se edita no le sirve al alumno
const isEditUrl = url => /\/edit([?#]|$)/.test(url)

/* Enlace del formulario de Google donde el alumno envía sus datos y su consentimiento firmado */
export default function PaymentFormLink({ period, busy, onSave }) {
  const [value, setValue] = useState(period.payment_form_url ?? '')
  const url = value.trim()
  const problem = !url ? null
    : isEditUrl(url) ? 'Ese es el enlace para editar el formulario. Copia el que sale en «Enviar» o «Publicar».'
    : !isFormUrl(url) ? 'Tiene que empezar con https://forms.gle/ o https://docs.google.com/forms/.' : null
  return (
    <div className="form-row">
      <label className="form-label" htmlFor="payment-form">Enlace del formulario de Google</label>
      <div className="admin__row">
        <input id="payment-form" className="form-input" type="url" placeholder="https://forms.gle/…" value={value} disabled={busy}
          onChange={e => setValue(e.target.value)} />
        <Button size="sm" variant="ghost" disabled={busy || !url || Boolean(problem) || url === period.payment_form_url} onClick={() => onSave(url)}>Guardar</Button>
      </div>
      {problem ? <div className="alert alert--error" role="alert">{problem}</div>
        : <span className="admin__muted">Ahí cada alumno envía sus datos y su consentimiento de pago firmado. Los alumnos lo ven cuando les abras el formulario.</span>}
    </div>
  )
}
