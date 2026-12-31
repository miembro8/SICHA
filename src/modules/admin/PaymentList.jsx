import CourseName from '../../components/CourseName'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { approveSignature, approveSignatures, closeDecisions, closePayment, getPaymentList, openPaymentForm, updatePeriod } from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import LetterTag from '../../components/LetterTag'
import { prettyPersonName } from '../../shared/personName'
import { isPast, paymentPhase } from '../../shared/paymentPhase'
import { soles } from '../student/summer/shared/price'
import ConfirmButton from './ConfirmButton'
import DateField, { isFuture, isShortNotice, timeLeft } from './PeriodDateField'
import FormReview from './FormReview'
import PaymentFormLink from './PaymentFormLink'
import { matchResponses, readResponses, withFormData } from './formResponses'
import { paymentSheets } from './paymentExcel'
import { shortDate } from './localDate'

const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
// Sigue en el curso. Con carta el alumno es fijo: no necesita decidir ni la firma para quedarse
const ACTIVE = ['sin_decidir', 'confirmo', 'sin_confirmar', 'sigue']
const isActive = r => ACTIVE.includes(r.answer)
const stays = r => r.answer === 'sigue' || (r.answer === 'sin_confirmar' && r.has_letter)
const hasConfirmed = r => r.answer === 'confirmo' || (r.answer === 'sin_decidir' && r.has_letter)

const STATE = {
  sin_decidir: ['is-pending', 'No responde todavía'], confirmo: ['is-ok', 'Confirmó'], sin_confirmar: ['is-pending', 'Falta aprobar su firma'],
  sigue: ['is-ok', 'Firma aprobada'], descarto: ['', 'Lo descartó'], no_decidio: ['', 'Salió: no respondió'],
  no_respondio: ['', 'Salió: sin firma aprobada'], curso_cerrado: ['', 'El curso se cerró']
}
const stateOf = r => (r.answer === 'sin_decidir' && r.has_letter ? ['is-ok', 'Fijo por carta'] : STATE[r.answer])

const matches = (r, q) => !q || plain(`${r.student_name} ${prettyPersonName(r.student_name)} ${r.student_code}`).includes(q)

/* Los alumnos de un curso y en qué quedó cada uno */
function Students({ rows }) {
  const [search, setSearch] = useState('')
  const visible = rows.filter(r => matches(r, plain(search.trim())))
    .sort((a, b) => Number(isActive(b)) - Number(isActive(a)) || a.student_name.localeCompare(b.student_name, 'es'))
  return (
    <div className="pay-mark">
      <input className="form-input pay-mark__search" type="search" aria-label="Buscar alumno" placeholder="Buscar por nombre o código"
        value={search} onChange={e => setSearch(e.target.value)} />
      <ul>
        {visible.map(r => {
          const [tone, label] = stateOf(r)
          return (
            <li key={r.student_id}>
              <span><strong>{prettyPersonName(r.student_name)}</strong> <span className="admin__muted">{r.student_code}</span></span>
              <span className={`pay-mark__state ${tone}`}>{label}</span>
            </li>
          )
        })}
        {visible.length === 0 && <li className="admin__muted">Ningún alumno coincide.</li>}
      </ul>
    </div>
  )
}

/* Un curso por fila: cuántos siguen y qué pasaría si se cierra ahora */
function CourseTable({ rows, demand, phase, onDownload }) {
  const [opened, setOpened] = useState(null)      // course_id con sus alumnos a la vista
  const courses = [...new Map(rows.map(r => [r.course_id, r])).values()]
  const isClosed = phase === 'cerrada'
  // Qué se cuenta en cada paso; la primera columna es la que se compara con el mínimo
  const columns = {
    decidir: [['Confirmaron', hasConfirmed], ['Descartaron', r => r.answer === 'descarto'], ['Sin responder', r => r.answer === 'sin_decidir' && !r.has_letter]],
    preparar: [['Siguen', isActive]],
    formulario: [['Firmas aprobadas', r => r.answer === 'sigue'], ['Por aprobar', r => r.answer === 'sin_confirmar']],
    cerrada: [['Quedaron', stays], ['Salieron al cerrar', r => r.answer === 'no_respondio']]
  }[phase]
  const staying = { decidir: hasConfirmed, preparar: isActive }[phase] ?? stays
  const last = isClosed ? 'Precio por alumno' : phase === 'preparar' ? 'Resultado' : 'Si cierras ahora'
  return (
    <div className="admin__table">
      <table className="tbl">
        <thead><tr><th>Curso</th>{columns.map(([name]) => <th key={name}>{name}</th>)}<th>Mínimo</th><th>{last}</th><th></th></tr></thead>
        <tbody>
          {courses.map(c => {
            const mine = rows.filter(r => r.course_id === c.course_id)
            const count = f => mine.filter(f).length
            const d = demand.find(x => x.course_id === c.course_id)
            const { min_interested: min, has_letter: hasLetter } = d ?? {}
            const left = count(staying)
            const lacking = hasLetter ? 0 : min - left
            const price = isClosed ? mine.find(r => r.amount != null)?.amount
              : d?.price_total != null && left > 0 ? Number(d.price_total) / left : null
            const isOpen = opened === c.course_id
            return (
              <Fragment key={c.course_id}>
                <tr>
                  <td>
                    <strong><CourseName name={c.course_name} code={c.course_code} /></strong> {hasLetter && <LetterTag />}<div className="admin__muted">{c.course_code}</div>
                    {c.is_dropped && <span className="admin__state">Se cerró: quedó bajo el mínimo</span>}
                  </td>
                  {columns.map(([name, test], i) => (
                    <td key={name} data-label={name}>
                      {c.is_dropped ? '—' : i === 0 ? <strong style={{ fontSize: 18, color: count(test) >= min ? 'var(--c-success)' : undefined }}>{count(test)}</strong> : count(test)}
                    </td>
                  ))}
                  <td data-label="Mínimo">{min}</td>
                  <td data-label={last}>
                    {c.is_dropped ? '—'
                      : !isClosed && lacking > 0 ? <span className="pay-mark__state is-pending">Se cierra: {lacking === 1 ? 'falta 1' : `faltan ${lacking}`}</span>
                      : isClosed ? (price != null ? soles(price) : '—')
                      : <span className="pay-mark__state is-ok">Sigue{price != null && `: ${soles(price)}`}</span>}
                  </td>
                  <td>
                    <div className="pay-mark__actions">
                      <Button size="sm" variant={isOpen ? 'primary' : 'ghost'} aria-expanded={isOpen} onClick={() => setOpened(isOpen ? null : c.course_id)}>
                        {isOpen ? 'Ocultar alumnos' : 'Ver alumnos'}
                      </Button>
                      {onDownload && left > 0 && !c.is_dropped && (
                        <button type="button" className="admin__discard" onClick={() => onDownload(mine.filter(stays), `-${c.course_code}`)}>Excel de este curso</button>
                      )}
                    </div>
                  </td>
                </tr>
                {isOpen && <tr className="pay-mark__row"><td colSpan={columns.length + 4}><Students rows={mine} /></td></tr>}
              </Fragment>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/* Correos de quienes siguen, separados por comas para pegarlos de una vez en Google Forms */
function Emails({ students }) {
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

/* Un alumno por fila: si envió el formulario, su consentimiento y la aprobación de su firma */
function Signatures({ students, match, verdicts, saving, onApprove }) {
  const [search, setSearch] = useState('')
  const [onlyPending, setOnlyPending] = useState(false)
  const pending = students.filter(s => !s.approved)
  const visible = (onlyPending ? pending : students).filter(s => matches(s, plain(search.trim())))
  return (
    <>
      <div className="pay-sign__tools">
        <input className="form-input pay-mark__search" type="search" aria-label="Buscar alumno" placeholder="Buscar por nombre o código"
          value={search} onChange={e => setSearch(e.target.value)} />
        <label><input type="checkbox" checked={onlyPending} onChange={e => setOnlyPending(e.target.checked)} /> Solo las que faltan ({pending.length})</label>
      </div>
      <div className="admin__table pay-sign">
        <table className="tbl">
          <thead><tr><th>Alumno</th><th>Cursos que confirmó</th><th>Formulario</th><th>Consentimiento</th><th>Tu revisión</th></tr></thead>
          <tbody>
            {visible.map(s => {
              const sent = match?.dataOf.get(s.student_id)
              return (
                <tr key={s.student_id}>
                  <td><strong>{prettyPersonName(s.student_name)}</strong><div className="admin__muted">{s.student_code}</div></td>
                  <td data-label="Cursos">{s.courses.map(c => <div key={c.course_id}><CourseName name={c.course_name} code={c.course_code} /></div>)}</td>
                  <td data-label="Formulario">
                    {sent ? <span className="pay-mark__state is-ok">Enviado</span> : match ? <span className="pay-mark__state is-pending">No lo envió</span> : '—'}
                    {sent && !sent.isOwn && <div className="admin__muted">Con otro correo: {sent.email || 'sin correo'}</div>}
                  </td>
                  <td data-label="Consentimiento">
                    {sent?.fileUrl ? <a href={sent.fileUrl} target="_blank" rel="noopener noreferrer">Ver consentimiento ↗</a> : sent ? 'Sin archivo' : '—'}
                  </td>
                  <td data-label="Tu revisión">
                    {s.approved ? (
                      <div className="pay-mark__actions">
                        <span className="pay-mark__state is-ok">✓ Firma aprobada</span>
                        <button type="button" className="admin__discard" disabled={saving} onClick={() => onApprove(s, false)}>Quitar aprobación</button>
                      </div>
                    ) : verdicts[s.student_id] === 'out' ? 'Lo dejaste fuera' : sent?.fileUrl ? <Button size="sm" disabled={saving} onClick={() => onApprove(s, true)}>Aprobar firma</Button>
                      : match ? (s.isFixed ? 'Sigue por carta' : 'Sale al cerrar') : 'Sube las respuestas'}
                  </td>
                </tr>
              )
            })}
            {visible.length === 0 && <tr><td colSpan={5} className="admin__muted">{onlyPending && !search ? 'No falta ninguna firma.' : 'Ningún alumno coincide.'}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}

/* Confirmación final, un paso a la vez: decisiones de los alumnos, acceso al formulario, firmas, cierre y el Excel para
   el área que genera las órdenes de pago. `demand`: cursos con su mínimo; cambia en vivo y entonces se vuelve a consultar. */
export default function PaymentList({ period, demand, onPeriodChange }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)          // { name, responses }: solo en memoria, se pierde al salir
  const [verdicts, setVerdicts] = useState({})    // qué decidió el admin con cada respuesta que no coincide
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)

  const load = () => getPaymentList(period.id).then(r => { setRows(r); setError(null) })
  useEffect(() => {
    let alive = true
    getPaymentList(period.id).then(r => { if (alive) { setRows(r); setError(null) } }, e => alive && setError(e.message))
    return () => { alive = false }
  }, [period.id, demand])
  const match = useMemo(() => (form && rows ? matchResponses(form.responses, rows) : null), [form, rows])
  // Un alumno por fila, con los cursos en los que sigue
  const students = useMemo(() => {
    const byId = new Map()
    for (const r of (rows ?? []).filter(isActive)) {
      const s = byId.get(r.student_id) ?? { ...r, courses: [] }
      s.courses.push(r)
      byId.set(r.student_id, s)
    }
    return [...byId.values()].map(s => ({ ...s, approved: s.courses.every(c => c.answer === 'sigue'), isFixed: s.courses.some(c => c.has_letter) }))
      .sort((a, b) => a.student_name.localeCompare(b.student_name, 'es'))
  }, [rows])

  if (!rows) return error ? <div className="alert alert--error">{error}</div> : null
  if (!rows.length) return null

  const phase = paymentPhase(period)
  const isDue = isPast(period.payment_closes_at)
  const final = rows.filter(stays)
  const noData = match ? students.filter(s => s.courses.some(stays) && !match.dataOf.has(s.student_id)) : []
  const undecided = new Set(rows.filter(r => r.answer === 'sin_decidir' && !r.has_letter).map(r => r.student_id)).size
  const unsigned = students.filter(s => !s.approved).length

  async function run(action) {
    setSaving(true); setError(null)
    try { await action() } catch (e) { setError(e.message) } finally { setSaving(false) }
  }
  const runAndReload = action => run(async () => { await action(); await onPeriodChange(); await load() })
  function pickFile(e) {
    const file = e.target.files[0]
    e.target.value = ''                           // para poder subir otra vez el mismo archivo
    if (file) run(async () => { const responses = await readResponses(file); setForm({ name: file.name, responses }); setVerdicts({}) })
  }
  const download = (list, suffix = '') => run(async () => {
    const { default: writeExcelFile } = await import('write-excel-file/browser')
    await writeExcelFile(paymentSheets(period.name, withFormData(list, match.dataOf))).toFile(`orden-de-pago-${period.code}${suffix}.xlsx`.replace(/\s+/g, '-'))
  })
  const upload = (
    <>
      <input ref={fileRef} type="file" accept=".xlsx" hidden aria-label="Excel de respuestas" onChange={pickFile} />
      <Button size="sm" variant={form ? 'ghost' : 'primary'} disabled={saving} onClick={() => fileRef.current.click()}>{form ? 'Subir otro Excel' : 'Subir respuestas de Google'}</Button>
    </>
  )
  const howTo = 'En Google: Respuestas → Ver en Hojas de cálculo → Archivo → Descargar → Excel (.xlsx). Los datos personales no se guardan en SICHA.'
  const fileNote = match && (
    <p className="admin__muted">
      {form.name}: {plural(form.responses.length, 'respuesta', 'respuestas')}.
      {match.unknown.length > 0 && <> {match.unknown.length === 1 ? 'Una no es de ningún alumno que siga' : `${match.unknown.length} no son de ningún alumno que siga`}: {match.unknown.map(x => `${x.who} (${x.detail})`).join('; ')}.</>}
    </p>
  )
  const errorBox = error && <div className="alert alert--error" role="alert">{error}</div>

  if (phase === 'decidir') {
    return (
      <>
        {errorBox}
        <Card title="Paso 1 · Los alumnos deciden" actions={<Button size="sm" variant="ghost" disabled={saving} onClick={() => run(load)}>Actualizar</Button>}>
          <p className="admin__muted" style={{ marginTop: 0 }}>
            {isDue ? `El plazo venció el ${shortDate(period.payment_closes_at)}. Revisa qué cursos siguen y cierra las decisiones, o amplía el plazo.`
              : `Cada alumno confirma o descarta sus cursos hasta el ${shortDate(period.payment_closes_at)}. SICHA no cierra sola: después de esa fecha cierras tú.`}
          </p>
          <CourseTable rows={rows} demand={demand} phase={phase} />
          <div className="pay-step">
            <DateField key={`date-${period.payment_closes_at}`} p={period} field="payment_closes_at" busy={saving} run={runAndReload} />
            <ConfirmButton label="Cerrar decisiones" yes="Sí, cerrar" disabled={saving}
              ask={`${isDue ? '' : 'El plazo de los alumnos todavía no vence. '}${undecided ? `${undecided === 1 ? 'El alumno que no respondió sale' : `Los ${undecided} alumnos que no respondieron salen`} de la lista. ` : ''}Los cursos que queden bajo su mínimo se cierran, salvo los que tienen carta. Se avisará a los alumnos. No se deshace.`}
              onConfirm={() => runAndReload(() => closeDecisions(period.id))} />
          </div>
        </Card>
      </>
    )
  }

  const close = (
    <ConfirmButton label="Cerrar y fijar precios" yes="Sí, cerrar" disabled={saving}
      ask={`${phase === 'formulario' && !isDue ? 'El plazo de los alumnos todavía no vence. ' : ''}${unsigned ? `${unsigned === 1 ? 'Falta aprobar 1 firma' : `Faltan aprobar ${unsigned} firmas`}: esos alumnos salen de la lista (los de un curso con carta se quedan). ` : ''}Los cursos que queden bajo su mínimo se cierran, salvo los que tienen carta, y el precio queda fijo. Se avisará a los alumnos. No se deshace.`}
      onConfirm={() => runAndReload(() => closePayment(period.id))} />
  )

  if (phase === 'preparar') {
    const canOpen = Boolean(period.payment_form_url) && isFuture(period.payment_closes_at)
    return (
      <>
        {errorBox}
        <Card title="Paso 2 · Dar acceso al formulario">
          {students.length === 0 ? (
            <>
              <p style={{ marginTop: 0 }}>Ningún curso llegó a su mínimo, así que nadie tiene que llenar el formulario.</p>
              {close}
            </>
          ) : (
            <div className="pay-step">
              <p><strong>{plural(students.length, 'alumno sigue', 'alumnos siguen')} en al menos un curso.</strong> Copia sus correos y pégalos en Google Forms: «Publicar» → «Gestionar respondedores», con acceso restringido.</p>
              <Emails students={students} />
              <PaymentFormLink key={`form-${period.payment_form_url}`} period={period} busy={saving}
                onSave={url => runAndReload(() => updatePeriod(period.id, { payment_form_url: url }))} />
              <DateField key={`date-${period.payment_closes_at}`} p={period} field="payment_closes_at" busy={saving} run={runAndReload} />
              <ConfirmButton label="Abrir el formulario a los alumnos" disabled={saving || !canOpen}
                yes={isShortNotice(period.payment_closes_at) ? `Abrir con solo ${timeLeft(period.payment_closes_at)}` : 'Sí, abrir'}
                ask={`Les aparecerá el enlace en SICHA y se les avisará que tienen hasta el ${shortDate(period.payment_closes_at)}. Antes, pega los correos en Google: si no, el formulario no los dejará entrar.`}
                onConfirm={() => runAndReload(() => openPaymentForm(period.id))} />
              {!canOpen && <span className="admin__muted">Para abrirlo falta {!period.payment_form_url ? 'guardar el enlace' : ''}{!period.payment_form_url && !isFuture(period.payment_closes_at) ? ' y ' : ''}{!isFuture(period.payment_closes_at) ? 'guardar hasta cuándo se envía' : ''}.</span>}
            </div>
          )}
        </Card>
        <Card title="Cómo quedaron los cursos"><CourseTable rows={rows} demand={demand} phase={phase} /></Card>
      </>
    )
  }

  if (phase === 'formulario') {
    return (
      <>
        {errorBox}
        <Card title="Paso 3 · Revisar el formulario">
          <FormReview period={period} students={students} match={match} verdicts={verdicts} setVerdicts={setVerdicts} saving={saving} run={run}
            upload={upload} howTo={howTo} fileNote={fileNote}
            onApprove={(yes, no) => run(async () => {
              try { await approveSignatures(period.id, yes, no) } finally { await load() }
            })} />
          <details className="pay-access">
            <summary>Alumnos y firmas, uno por uno ({students.length - unsigned} de {students.length} aprobadas)</summary>
            <div className="pay-access__body">
              <Signatures students={students} match={match} verdicts={verdicts} saving={saving}
                onApprove={(s, approved) => run(async () => { await approveSignature(period.id, s.student_id, approved); await load() })} />
            </div>
          </details>
          <details className="pay-access">
            <summary>Correos con acceso y enlace del formulario</summary>
            <div className="pay-step">
              <Emails students={students} />
              <PaymentFormLink key={`form-${period.payment_form_url}`} period={period} busy={saving}
                onSave={url => runAndReload(() => updatePeriod(period.id, { payment_form_url: url }))} />
            </div>
          </details>
        </Card>
        <Card title="Paso 4 · Cerrar y sacar la orden de pago">
          <p className="admin__muted" style={{ marginTop: 0 }}>
            {isDue ? `El plazo del formulario venció el ${shortDate(period.payment_closes_at)}. Termina de revisar y cierra cuando estés listo.`
              : `El formulario vence el ${shortDate(period.payment_closes_at)}. SICHA no cierra sola: después de esa fecha terminas de revisar y cierras tú.`}
            {' '}Al cerrar podrás armar el Excel de la orden de pago.
          </p>
          <CourseTable rows={rows} demand={demand} phase={phase} />
          <div className="pay-step">{close}</div>
        </Card>
      </>
    )
  }

  return (
    <>
      {errorBox}
      <Card title="Excel de la orden de pago" actions={upload}>
        <p className="admin__muted" style={{ marginTop: 0 }}>
          La confirmación ya cerró: la lista y los precios son definitivos. Sube el Excel de respuestas y SICHA lo une con el curso y el monto de cada alumno. {howTo}
        </p>
        {fileNote}
        {match && (
          <>
            {match.badData.length > 0 && (
              <div className="alert alert--warning">
                <span><strong>Revisa estos datos en el Excel:</strong> {match.badData.map(x => `${prettyPersonName(x.who)} (${x.fields.join(', ')})`).join('; ')}.</span>
              </div>
            )}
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
      <Card title="Alumnos por curso"><CourseTable rows={rows} demand={demand} phase={phase} onDownload={match && download} /></Card>
    </>
  )
}
