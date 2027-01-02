import { useEffect, useRef, useState } from 'react'
import Button from '../../components/Button'
import { correctOrderData } from '../../services/admin.service'

const FIELDS = [
  ['document_number', 'DNI', v => /^(\d{8}|[0-9A-Z]{9,12})$/i.test(v) || 'El DNI tiene 8 números.'],
  ['phone', 'Celular', v => /^9\d{8}$/.test(v) || 'El celular tiene 9 números y empieza con 9.'],
  ['address', 'Dirección', v => (v !== '' && v.length <= 200) || 'Escribe la dirección, de hasta 200 letras.'],
  ['bank', 'Banco', v => v !== '' || 'Elige el banco.'],
  ['fileUrl', 'Enlace del consentimiento en Drive', v => /^https:\/\/\S+$/.test(v) || 'El enlace tiene que empezar con https://.']
]

/* Corrige los datos de un alumno, también el enlace de su consentimiento. Con `onlyLink`, solo ese enlace.
   Se comprueba lo que cambia: lo que ya venía del formulario puede quedarse como está. */
export default function OrderDataForm({ periodId, studentId, data, onlyLink, onSaved, onCancel }) {
  const fields = onlyLink ? FIELDS.slice(-1) : FIELDS
  const before = Object.fromEntries(FIELDS.map(([key]) => [key, data[key] ?? '']))
  const [values, setValues] = useState(before)
  const [problem, setProblem] = useState(null)
  const [saving, setSaving] = useState(false)
  // La lista tiene su propio desplazamiento: que el error y los botones queden a la vista
  const endRef = useRef(null)
  useEffect(() => { endRef.current.scrollIntoView({ block: 'nearest' }) }, [problem])
  const changed = fields.filter(([key]) => values[key].trim() !== before[key])

  async function submit(e) {
    e.preventDefault()
    const wrong = changed.map(([key, , check]) => check(values[key].trim())).find(r => r !== true)
    if (wrong) { setProblem(wrong); return }
    setSaving(true); setProblem(null)
    try { await correctOrderData(periodId, studentId, values); await onSaved() } catch (err) { setProblem(err.message); setSaving(false) }
  }
  return (
    <form className="order-form" onSubmit={submit} noValidate>
      {fields.map(([key, label]) => (
        <label key={key} className={key === 'address' || key === 'fileUrl' ? 'is-wide' : ''}>
          <span className="form-label">{label}</span>
          {key === 'bank' ? (
            <select className="form-input" value={values.bank} disabled={saving} onChange={e => setValues(v => ({ ...v, bank: e.target.value }))}>
              {!before.bank && <option value="">Sin banco</option>}
              <option>BCP</option><option>Scotiabank</option>
            </select>
          ) : (
            <input className="form-input" value={values[key]} disabled={saving} autoFocus={key === fields[0][0]}
              type={key === 'fileUrl' ? 'url' : 'text'} inputMode={key === 'phone' ? 'numeric' : undefined}
              onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))} />
          )}
        </label>
      ))}
      {problem && <div className="alert alert--error is-wide" role="alert">{problem}</div>}
      <div ref={endRef} className="order-form__actions is-wide">
        <Button size="sm" type="submit" disabled={saving || changed.length === 0}>{saving ? 'Guardando…' : 'Guardar'}</Button>
        <Button size="sm" variant="ghost" type="button" disabled={saving} onClick={onCancel}>Cancelar</Button>
      </div>
    </form>
  )
}
