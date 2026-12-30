import CourseName from '../../components/CourseName'
import { Fragment, useEffect, useState } from 'react'
import { getPaymentList, setConsents } from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import LetterTag from '../../components/LetterTag'
import { prettyPersonName } from '../../shared/personName'
import { soles } from '../student/summer/shared/price'
import { paymentSheets } from './paymentExcel'
import { shortDate } from './localDate'

const ANSWER = {
  sin_confirmar: 'Falta el consentimiento', falta: 'Faltan sus datos', sigue: 'Completo', se_retiro: 'Se retiró',
  no_respondio: 'Salió: sin consentimiento', sin_datos: 'Salió: sin sus datos', curso_cerrado: 'El curso se cerró'
}
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

async function download(period, rows, suffix) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(paymentSheets(period.name, rows)).toFile(`orden-de-pago-${period.code}${suffix}.xlsx`.replace(/\s+/g, '-'))
}

/* Los alumnos de un curso. Con la confirmación abierta, el admin marca a quienes firmaron su consentimiento de pago */
function Students({ rows, canMark, onSave }) {
  const [changes, setChanges] = useState({})      // student_id → marcado, solo lo que cambia
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const isOn = r => changes[r.student_id] ?? r.confirmed
  const active = r => ['sin_confirmar', 'falta', 'sigue'].includes(r.answer)
  const pending = rows.filter(r => active(r) && r.student_id in changes && changes[r.student_id] !== r.confirmed)
  const q = plain(search.trim())
  const visible = rows.filter(r => !q || plain(`${r.student_name} ${prettyPersonName(r.student_name)} ${r.student_code}`).includes(q))
    .sort((a, b) => Number(active(b)) - Number(active(a)) || a.student_name.localeCompare(b.student_name, 'es'))

  async function save() {
    setSaving(true); setError(null)
    try {
      const ids = on => pending.filter(r => changes[r.student_id] === on).map(r => r.student_id)
      await onSave(ids(true), ids(false))
      setChanges({})
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  return (
    <div className="pay-mark">
      <input className="form-input pay-mark__search" type="search" aria-label="Buscar alumno" placeholder="Buscar por nombre o código"
        value={search} onChange={e => setSearch(e.target.value)} />
      <ul>
        {visible.map(r => {
          const ok = active(r) && (r.has_letter || r.confirmed)
          return (
            <li key={r.student_id}>
              <label>
                {canMark && active(r) && !r.has_letter && (
                  <input type="checkbox" checked={isOn(r)} disabled={saving}
                    onChange={e => setChanges(c => ({ ...c, [r.student_id]: e.target.checked }))} />
                )}
                <span><strong>{prettyPersonName(r.student_name)}</strong> <span className="admin__muted">{r.student_code}</span></span>
              </label>
              <span className={`pay-mark__state ${ok ? 'is-ok' : r.answer === 'sin_confirmar' ? 'is-pending' : ''}`}>
                {r.has_letter && active(r) ? (r.answer === 'sigue' ? 'Con carta, completo' : 'Con carta, faltan sus datos')
                  : r.answer === 'falta' ? 'Confirmado, faltan sus datos'
                  : r.answer === 'sigue' ? 'Confirmado, con sus datos' : ANSWER[r.answer]}
              </span>
            </li>
          )
        })}
        {visible.length === 0 && <li className="admin__muted">Ningún alumno coincide.</li>}
      </ul>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {canMark && rows.some(r => active(r) && !r.has_letter) && (
        <div className="pay-mark__save">
          <Button size="sm" disabled={saving || pending.length === 0} onClick={save}>
            {saving ? 'Guardando…' : pending.length ? `Guardar ${pending.length} ${pending.length === 1 ? 'cambio' : 'cambios'}` : 'Guardar confirmados'}
          </Button>
          <span className="admin__muted">A quien marques le llega un aviso para llenar sus datos. Puedes corregirlo hasta que cierre la confirmación.</span>
        </div>
      )}
    </div>
  )
}

/* Confirmación final: quiénes firmaron su consentimiento de pago, quiénes llenaron sus datos y el Excel para el área
   que genera las órdenes de pago. `demand`: cursos con su mínimo; cambia en vivo y entonces se vuelve a consultar. */
export default function PaymentList({ period, demand }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [opened, setOpened] = useState(null)      // course_id con sus alumnos a la vista

  const load = () => getPaymentList(period.id).then(r => { setRows(r); setError(null) })
  useEffect(() => {
    let alive = true
    getPaymentList(period.id).then(r => { if (alive) { setRows(r); setError(null) } }, e => alive && setError(e.message))
    return () => { alive = false }
  }, [period.id, demand])

  if (!rows) return error ? <div className="alert alert--error">{error}</div> : null
  if (!rows.length) return null

  const isClosed = Boolean(period.payment_closed_at)
  const canMark = !isClosed
  // Con carta el alumno es fijo: al cerrar va en el Excel aunque no haya llenado sus datos
  const stays = r => r.answer === 'sigue' || (isClosed && r.answer === 'falta')
  const ready = rows.filter(stays)
  const incomplete = isClosed ? rows.filter(r => r.answer === 'falta') : []
  const courses = [...new Map(rows.map(r => [r.course_id, r])).values()]
  const save = (list, suffix = '') => download(period, list, suffix).catch(e => setError(e.message))

  return (
    <Card title="Confirmados con consentimiento de pago"
      actions={<Button size="sm" disabled={!ready.length} onClick={() => save(ready)}>Descargar Excel</Button>}>
      <p className="admin__muted" style={{ marginTop: 0 }}>
        {isClosed
          ? 'La confirmación ya cerró: la lista y los precios son definitivos. Envía el Excel al área que genera las órdenes de pago.'
          : `Marca a quienes figuran en la lista de Secretaría: recién ahí pueden llenar sus datos. Cierra el ${shortDate(period.payment_closes_at)}: sale quien no esté confirmado o no llenó sus datos, se cierra el curso que quede bajo su mínimo y el precio queda fijo. En un curso con carta, los alumnos son fijos y no se cierra.`}
        {' '}El Excel trae a quienes están completos, en una hoja con todos y una por curso.
      </p>
      {error && <div className="alert alert--error">{error}</div>}
      {incomplete.length > 0 && (
        <div className="alert alert--warning">
          <strong>Faltan datos de {new Set(incomplete.map(r => r.student_id)).size === 1 ? 'un alumno fijo' : `${new Set(incomplete.map(r => r.student_id)).size} alumnos fijos`} por carta.</strong>
          {' '}En el Excel salen con las celdas vacías: pídeles sus datos y complétalas antes de enviarlo.
        </div>
      )}
      <div className="admin__table">
        <table className="tbl">
          <thead><tr><th>Curso</th><th>Confirmados</th><th>{isClosed ? 'Salieron al cerrar' : 'Faltan confirmar'}</th><th>Llenaron sus datos</th><th>Se retiraron</th><th>Mínimo</th><th>{isClosed ? 'Precio por alumno' : 'Precio si cierras hoy'}</th><th></th></tr></thead>
          <tbody>
            {courses.map(c => {
              const mine = rows.filter(r => r.course_id === c.course_id)
              const count = (...answers) => mine.filter(r => answers.includes(r.answer)).length
              const isDropped = count('curso_cerrado') > 0
              const d = demand.find(x => x.course_id === c.course_id)
              const { min_interested: min, has_letter: hasLetter } = d ?? {}
              const confirmed = count('falta', 'sigue')
              // Al cerrar quedan los completos; con carta, todos
              const final = hasLetter ? confirmed : count('sigue')
              const lacking = hasLetter ? 0 : min - final
              const price = isClosed ? mine.find(r => r.amount != null)?.amount
                : d?.price_total != null && final > 0 ? Number(d.price_total) / final : null
              const isOpen = opened === c.course_id
              return (
                <Fragment key={c.course_id}>
                  <tr>
                    <td>
                      <strong><CourseName name={c.course_name} code={c.course_code} /></strong> {hasLetter && <LetterTag />}<div className="admin__muted">{c.course_code}</div>
                      {isDropped && <span className="admin__state">Se cerró: quedó bajo el mínimo</span>}
                    </td>
                    <td data-label="Confirmados"><strong style={{ fontSize: 18, color: confirmed >= min || hasLetter ? 'var(--c-success)' : undefined }}>{isDropped ? '—' : confirmed}</strong></td>
                    <td data-label={isClosed ? 'Salieron al cerrar' : 'Faltan confirmar'}>{isDropped ? '—' : isClosed ? count('no_respondio', 'sin_datos') : count('sin_confirmar')}</td>
                    <td data-label="Llenaron sus datos">{isDropped ? '—' : `${count('sigue')} de ${confirmed}`}</td>
                    <td data-label="Se retiraron">{isDropped ? '—' : count('se_retiro')}</td>
                    <td data-label="Mínimo">{min}</td>
                    <td data-label={isClosed ? 'Precio por alumno' : 'Precio si cierras hoy'}>
                      {!isClosed && lacking > 0
                        ? <span className="pay-mark__state is-pending">Se cerraría: {lacking === 1 ? 'falta 1 completo' : `faltan ${lacking} completos`}</span>
                        : price != null ? soles(price) : '—'}
                    </td>
                    <td>
                      <div className="pay-mark__actions">
                        <Button size="sm" variant={isOpen ? 'primary' : 'ghost'} aria-expanded={isOpen} onClick={() => setOpened(isOpen ? null : c.course_id)}>
                          {isOpen ? 'Ocultar alumnos' : canMark && !hasLetter ? 'Marcar alumnos' : 'Ver alumnos'}
                        </Button>
                        {ready.some(r => r.course_id === c.course_id) && (
                          <button type="button" className="admin__discard" onClick={() => save(mine.filter(stays), `-${c.course_code}`)}>Excel de este curso</button>
                        )}
                      </div>
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="pay-mark__row"><td colSpan={8}>
                      <Students rows={mine} canMark={canMark}
                        onSave={async (confirm, remove) => { await setConsents(period.id, c.course_id, confirm, remove); await load() }} />
                    </td></tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
