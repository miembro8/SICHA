import CourseName from '../../components/CourseName'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { closePayment, getPaymentList, setConsents, updatePeriod } from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import LetterTag from '../../components/LetterTag'
import { prettyPersonName } from '../../shared/personName'
import { soles } from '../student/summer/shared/price'
import ConfirmButton from './ConfirmButton'
import PaymentFormLink from './PaymentFormLink'
import { matchResponses, readResponses, withFormData } from './formResponses'
import { paymentSheets } from './paymentExcel'
import { shortDate } from './localDate'
import { isSummerFinal } from './summerStages'

const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const isActive = r => ['sin_confirmar', 'sigue'].includes(r.answer)
// Con carta el alumno es fijo: sigue aunque no esté confirmado
const stays = r => r.answer === 'sigue' || (r.answer === 'sin_confirmar' && r.has_letter)

function stateOf(r) {
  if (r.answer === 'sigue') return ['is-ok', 'Confirmado']
  if (r.answer === 'sin_confirmar') return ['is-pending', r.has_letter ? 'Fijo por carta, falta su formulario' : 'Sin confirmar']
  return ['', r.answer === 'curso_cerrado' ? 'El curso se cerró' : 'Salió: no estaba confirmado']
}

/* Los alumnos de un curso. Mientras no se cierre, el admin puede marcarlos a mano */
function Students({ rows, canMark, onSave }) {
  const [changes, setChanges] = useState({})      // student_id → marcado, solo lo que cambia
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const isOn = r => changes[r.student_id] ?? r.answer === 'sigue'
  const pending = rows.filter(r => isActive(r) && r.student_id in changes && changes[r.student_id] !== (r.answer === 'sigue'))
  const q = plain(search.trim())
  const visible = rows.filter(r => !q || plain(`${r.student_name} ${prettyPersonName(r.student_name)} ${r.student_code}`).includes(q))
    .sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || a.student_name.localeCompare(b.student_name, 'es'))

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
          const [tone, label] = stateOf(r)
          return (
            <li key={r.student_id}>
              <label>
                {canMark && isActive(r) && (
                  <input type="checkbox" checked={isOn(r)} disabled={saving}
                    onChange={e => setChanges(c => ({ ...c, [r.student_id]: e.target.checked }))} />
                )}
                <span><strong>{prettyPersonName(r.student_name)}</strong> <span className="admin__muted">{r.student_code}</span></span>
              </label>
              <span className={`pay-mark__state ${tone}`}>{label}</span>
            </li>
          )
        })}
        {visible.length === 0 && <li className="admin__muted">Ningún alumno coincide.</li>}
      </ul>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {canMark && rows.some(isActive) && (
        <div className="pay-mark__save">
          <Button size="sm" disabled={saving || pending.length === 0} onClick={save}>
            {saving ? 'Guardando…' : pending.length ? `Guardar ${pending.length} ${pending.length === 1 ? 'cambio' : 'cambios'}` : 'Guardar confirmados'}
          </Button>
          <span className="admin__muted">A quien marques le llega un aviso. Puedes corregirlo hasta que cierres.</span>
        </div>
      )}
    </div>
  )
}

const who = x => (x.student ? prettyPersonName(x.who) : x.who)

/* Lo que salió al cruzar el Excel de respuestas con la lista */
function MatchResult({ match, isClosed, saving, onConfirm }) {
  const { ready, review, badData } = match
  const students = new Set(ready.map(r => r.student_id)).size
  const group = (count, title, items, tone = 'is-pending') => count > 0 && (
    <li>
      <span className={`pay-mark__state ${tone}`}>{count}</span>
      <details><summary>{title}</summary><ul>{items}</ul></details>
    </li>
  )
  return (
    <>
      <ul className="pay-match">
        {!isClosed && (ready.length > 0
          ? group(students, <strong>{students === 1 ? 'Listo para confirmar' : 'Listos para confirmar'}</strong>,
            ready.map(r => <li key={r.student_id + r.course_id}>{prettyPersonName(r.student_name)}: <CourseName name={r.course_name} code={r.course_code} /></li>), 'is-ok')
          : <li><span className="pay-mark__state is-ok">✓</span> No queda nadie nuevo por confirmar en este Excel.</li>)}
        {!isClosed && group(review.length, <strong>Por revisar</strong>, review.map((x, i) => <li key={i}><strong>{who(x)}</strong>: {x.why}</li>))}
        {group(badData.length, <strong>Con datos por corregir para la orden de pago</strong>,
          badData.map(x => <li key={x.who}><strong>{prettyPersonName(x.who)}</strong>: {x.fields.join(', ')}</li>))}
      </ul>
      {!isClosed && ready.length > 0 && (
        <Button disabled={saving} onClick={onConfirm}>{saving ? 'Confirmando…' : students === 1 ? 'Confirmar a 1 alumno' : `Confirmar a los ${students}`}</Button>
      )}
    </>
  )
}

/* Confirmación final: el enlace del formulario, las respuestas, los confirmados por curso, el cierre y el Excel para
   el área que genera las órdenes de pago. `demand`: cursos con su mínimo; cambia en vivo y entonces se vuelve a consultar. */
export default function PaymentList({ period, demand, onPeriodChange }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [opened, setOpened] = useState(null)      // course_id con sus alumnos a la vista
  const [form, setForm] = useState(null)          // { name, responses }: solo en memoria, se pierde al salir
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)

  const load = () => getPaymentList(period.id).then(r => { setRows(r); setError(null) })
  useEffect(() => {
    let alive = true
    getPaymentList(period.id).then(r => { if (alive) { setRows(r); setError(null) } }, e => alive && setError(e.message))
    return () => { alive = false }
  }, [period.id, demand])
  const match = useMemo(() => (form && rows ? matchResponses(form.responses, rows) : null), [form, rows])

  if (!rows) return error ? <div className="alert alert--error">{error}</div> : null
  if (!rows.length) return null

  const isClosed = Boolean(period.payment_closed_at)
  const isPublished = isSummerFinal(period.current_state)
  const isDue = period.payment_closes_at && new Date(period.payment_closes_at) <= new Date()
  const courses = [...new Map(rows.map(r => [r.course_id, r])).values()]
  const final = rows.filter(stays)
  const noData = match ? [...new Map(final.filter(r => !match.dataOf.has(r.student_id)).map(r => [r.student_id, r])).values()] : []

  async function run(action) {
    setSaving(true); setError(null)
    try { await action() } catch (e) { setError(e.message) } finally { setSaving(false) }
  }
  function pickFile(e) {
    const file = e.target.files[0]
    e.target.value = ''                           // para poder subir otra vez el mismo archivo
    if (file) run(async () => { const responses = await readResponses(file); setForm({ name: file.name, responses }) })
  }
  const confirmReady = () => run(async () => {
    try {
      for (const c of courses) {
        const ids = match.ready.filter(r => r.course_id === c.course_id).map(r => r.student_id)
        if (ids.length) await setConsents(period.id, c.course_id, ids, [])
      }
    } finally { await load() }
  })
  const download = (list, suffix = '') => run(async () => {
    const { default: writeExcelFile } = await import('write-excel-file/browser')
    await writeExcelFile(paymentSheets(period.name, withFormData(list, match.dataOf))).toFile(`orden-de-pago-${period.code}${suffix}.xlsx`.replace(/\s+/g, '-'))
  })
  const upload = (
    <>
      <input ref={fileRef} type="file" accept=".xlsx" hidden aria-label="Excel de respuestas" onChange={pickFile} />
      <Button size="sm" variant={form ? 'ghost' : 'primary'} disabled={saving} onClick={() => fileRef.current.click()}>{form ? 'Subir otro Excel' : 'Subir respuestas'}</Button>
    </>
  )

  return (
    <>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {!isClosed && (
        <Card title="1. Enlace del formulario">
          <PaymentFormLink key={period.payment_form_url} period={period} busy={saving}
            onSave={url => run(async () => { await updatePeriod(period.id, { payment_form_url: url }); await onPeriodChange() })} />
        </Card>
      )}

      <Card title={isClosed ? 'Excel de la orden de pago' : '2. Respuestas del formulario'} actions={upload}>
        <p className="admin__muted" style={{ marginTop: 0 }}>
          {isClosed
            ? 'La confirmación ya cerró: la lista y los precios son definitivos. Sube el Excel de respuestas y SICHA lo une con el curso y el monto de cada alumno. '
            : 'SICHA busca a cada alumno por su correo o su código, y tú confirmas. También puedes marcarlos a mano, más abajo. '}
          En Google: Respuestas → Ver en Hojas de cálculo → Archivo → Descargar → Excel (.xlsx). Los datos personales no se guardan en SICHA.
        </p>
        {match && (
          <>
            <p className="admin__muted">{form.name}: {plural(form.responses.length, 'respuesta', 'respuestas')}.</p>
            <MatchResult match={match} isClosed={isClosed} saving={saving} onConfirm={confirmReady} />
          </>
        )}
        {isClosed && match && (
          <>
            {noData.length > 0 && (
              <div className="alert alert--warning">
                <span><strong>{plural(noData.length, 'alumno no tiene', 'alumnos no tienen')} respuesta en este Excel:</strong> {noData.map(r => prettyPersonName(r.student_name)).join(', ')}.
                {' '}Saldrán con las celdas vacías: complétalas antes de enviarlo.</span>
              </div>
            )}
            <Button disabled={saving || !final.length} onClick={() => download(final)}>Descargar Excel de orden de pago</Button>
            <p className="admin__muted">Trae una hoja con todos y una por curso. Es para el área que genera las órdenes de pago.</p>
          </>
        )}
      </Card>

      <Card title={isClosed ? 'Confirmados por curso' : '3. Confirmados por curso'}>
        <div className="admin__table">
          <table className="tbl">
            <thead><tr><th>Curso</th><th>Confirmados</th><th>{isClosed ? 'Salieron al cerrar' : 'Sin confirmar'}</th><th>Mínimo</th><th>{isClosed ? 'Precio por alumno' : 'Precio si cierras hoy'}</th><th></th></tr></thead>
            <tbody>
              {courses.map(c => {
                const mine = rows.filter(r => r.course_id === c.course_id)
                const count = answer => mine.filter(r => r.answer === answer).length
                const isDropped = count('curso_cerrado') > 0
                const d = demand.find(x => x.course_id === c.course_id)
                const { min_interested: min, has_letter: hasLetter } = d ?? {}
                const confirmed = count('sigue')
                const left = mine.filter(stays).length
                const lacking = hasLetter ? 0 : min - left
                const price = isClosed ? mine.find(r => r.amount != null)?.amount
                  : d?.price_total != null && left > 0 ? Number(d.price_total) / left : null
                const isOpen = opened === c.course_id
                return (
                  <Fragment key={c.course_id}>
                    <tr>
                      <td>
                        <strong><CourseName name={c.course_name} code={c.course_code} /></strong> {hasLetter && <LetterTag />}<div className="admin__muted">{c.course_code}</div>
                        {isDropped && <span className="admin__state">Se cerró: quedó bajo el mínimo</span>}
                      </td>
                      <td data-label="Confirmados"><strong style={{ fontSize: 18, color: confirmed >= min ? 'var(--c-success)' : undefined }}>{isDropped ? '—' : confirmed}</strong></td>
                      <td data-label={isClosed ? 'Salieron al cerrar' : 'Sin confirmar'}>{isDropped ? '—' : count(isClosed ? 'no_respondio' : 'sin_confirmar')}</td>
                      <td data-label="Mínimo">{min}</td>
                      <td data-label={isClosed ? 'Precio por alumno' : 'Precio si cierras hoy'}>
                        {!isClosed && lacking > 0
                          ? <span className="pay-mark__state is-pending">Se cerraría: {lacking === 1 ? 'falta 1' : `faltan ${lacking}`}</span>
                          : price != null ? soles(price) : '—'}
                      </td>
                      <td>
                        <div className="pay-mark__actions">
                          <Button size="sm" variant={isOpen ? 'primary' : 'ghost'} aria-expanded={isOpen} onClick={() => setOpened(isOpen ? null : c.course_id)}>
                            {isOpen ? 'Ocultar alumnos' : isClosed ? 'Ver alumnos' : 'Marcar alumnos'}
                          </Button>
                          {isClosed && match && left > 0 && !isDropped && (
                            <button type="button" className="admin__discard" onClick={() => download(mine.filter(stays), `-${c.course_code}`)}>Excel de este curso</button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="pay-mark__row"><td colSpan={6}>
                        <Students rows={mine} canMark={!isClosed}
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

      {!isClosed && !isPublished && (
        <Card title="4. Cerrar y fijar precios">
          <p className="admin__muted" style={{ marginTop: 0 }}>
            {isDue ? `El plazo del formulario venció el ${shortDate(period.payment_closes_at)}. Termina de confirmar y cierra cuando estés listo.`
              : `El formulario vence el ${shortDate(period.payment_closes_at)}. SICHA no cierra sola: después de esa fecha terminas de confirmar y cierras tú.`}
            {' '}Al cerrar podrás armar el Excel de la orden de pago.
          </p>
          <ConfirmButton label="Cerrar y fijar precios" yes="Sí, cerrar" disabled={saving}
            ask={`${isDue ? '' : 'El plazo de los alumnos todavía no vence. '}Quien no esté confirmado sale de la lista (los de un curso con carta se quedan), los cursos que queden bajo su mínimo se cierran (salvo los que tienen carta) y el precio queda fijo. Se avisará a los alumnos. No se deshace.`}
            onConfirm={() => run(async () => { await closePayment(period.id); await onPeriodChange(); await load() })} />
        </Card>
      )}
    </>
  )
}
