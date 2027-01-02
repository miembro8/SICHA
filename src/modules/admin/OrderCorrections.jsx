import { Fragment, useEffect, useState } from 'react'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import { getSummerContact, setSummerContact } from '../../services/summer.service'
import OrderDataForm from './OrderDataForm'
import { oddData, plain } from './formResponses'

/* WhatsApp al que escriben los alumnos si un dato está mal */
function Contact() {
  const [saved, setSaved] = useState(null)
  const [value, setValue] = useState('')
  const [error, setError] = useState(null)
  useEffect(() => { getSummerContact().then(p => { setSaved(p ?? ''); setValue(p ?? '') }, () => {}) }, [])
  if (saved === null) return null
  const phone = value.trim()
  async function save() {
    setError(null)
    try { await setSummerContact(phone); setSaved(phone) } catch (e) { setError(e.message) }
  }
  return (
    <div className="form-row">
      <label className="form-label" htmlFor="summer-contact">WhatsApp para correcciones</label>
      <div className="admin__row">
        <input id="summer-contact" className="form-input" inputMode="numeric" placeholder="9 números" value={value} onChange={e => setValue(e.target.value)} />
        <Button size="sm" variant="ghost" disabled={phone === saved} onClick={save}>Guardar</Button>
      </div>
      {error ? <div className="alert alert--error" role="alert">{error}</div>
        : <span className="admin__muted">Lo ven, junto al correo del tercio, solo los alumnos que ya tienen sus datos aquí.</span>}
    </div>
  )
}

/* Lo que enviaron los alumnos, ya guardado en SICHA: se busca a uno y se corrige */
export default function OrderCorrections({ periodId, students, stored, onSaved }) {
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState(null)
  const q = plain(search)
  const odd = oddData(stored)
  const mine = students.filter(s => stored.has(s.student_id))
  const visible = mine.filter(s => !q || plain(`${s.student_name} ${prettyPersonName(s.student_name)} ${s.student_code}`).includes(q))
  return (
    <div className="order-data">
      <input className="form-input pay-mark__search" type="search" aria-label="Buscar alumno" placeholder="Buscar por nombre o código"
        value={search} onChange={e => setSearch(e.target.value)} />
      <div className="admin__table order-data__table">
        <table className="tbl">
          <thead><tr><th>Alumno</th><th>DNI</th><th>Dirección</th><th>Celular</th><th>Banco</th><th>Consentimiento</th><th></th></tr></thead>
          <tbody>
            {visible.map(s => {
              const d = stored.get(s.student_id)
              return (
                <Fragment key={s.student_id}>
                  <tr>
                    <td>
                      <strong>{prettyPersonName(s.student_name)}</strong><div className="admin__muted">{s.student_code}</div>
                      {odd.has(s.student_id) && <span className="pay-mark__state is-pending">Conviene {odd.get(s.student_id)}</span>}
                      {(d.corrected_at || d.consent_fixed_at) && <span className="pay-mark__state is-ok">Corregido</span>}
                    </td>
                    <td data-label="DNI">{d.document_number || '—'}</td>
                    <td data-label="Dirección">{d.address || '—'}</td>
                    <td data-label="Celular">{d.phone || '—'}</td>
                    <td data-label="Banco">{d.bank || '—'}</td>
                    <td data-label="Consentimiento">{d.fileUrl ? <a href={d.fileUrl} target="_blank" rel="noopener noreferrer">Abrir ↗</a> : 'Sin archivo'}</td>
                    <td><Button size="sm" variant="ghost" aria-expanded={editing === s.student_id} aria-label={`Corregir a ${prettyPersonName(s.student_name)}`}
                      onClick={() => setEditing(editing === s.student_id ? null : s.student_id)}>Corregir</Button></td>
                  </tr>
                  {editing === s.student_id && (
                    <tr className="pay-mark__row"><td colSpan={7}>
                      <OrderDataForm periodId={periodId} studentId={s.student_id} data={d} onCancel={() => setEditing(null)}
                        onSaved={async () => { await onSaved(); setEditing(null) }} />
                    </td></tr>
                  )}
                </Fragment>
              )
            })}
            {visible.length === 0 && <tr><td colSpan={7} className="admin__muted">Ningún alumno coincide.</td></tr>}
          </tbody>
        </table>
      </div>
      <Contact />
    </div>
  )
}
