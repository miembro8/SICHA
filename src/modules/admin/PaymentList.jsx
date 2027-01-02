import CourseName from '../../components/CourseName'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { clearOrderData, closePayment, getOrderData, getPaymentList, openPaymentForm, saveOrderData, saveReview, updatePeriod } from '../../services/admin.service'
import { Link } from 'react-router-dom'
import { getDataReports } from '../../services/myData.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import LetterTag from '../../components/LetterTag'
import { prettyPersonName } from '../../shared/personName'
import { isPast, paymentPhase } from '../../shared/paymentPhase'
import { soles } from '../student/summer/shared/price'
import ConfirmButton from './ConfirmButton'
import DateField, { isFuture, isShortNotice, timeLeft } from './PeriodDateField'
import Emails from './Emails'
import FormReview from './FormReview'
import FormSteps from './FormSteps'
import OrderCorrections from './OrderCorrections'
import PaymentFormLink from './PaymentFormLink'
import { matchResponses, orderRows, readResponses, withFormData } from './formResponses'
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
  sin_decidir: ['is-pending', 'No responde todavía'], confirmo: ['is-ok', 'Confirmó'], sin_confirmar: ['is-pending', 'Sin confirmar'],
  sigue: ['is-ok', 'Confirmado'], descarto: ['', 'Lo descartó'], no_decidio: ['', 'Salió: no respondió'],
  no_respondio: ['', 'Salió: no envió o no fue confirmado'], curso_cerrado: ['', 'El curso se cerró']
}
// Por qué no está confirmado, cuando ya se guardaron las respuestas
const DETAIL = {
  sin_confirmar: { no_envio: ['is-pending', 'No envió el formulario'], observado: ['is-pending', 'Observado'], por_revisar: ['is-pending', 'Por revisar'] },
  no_respondio: { no_envio: ['', 'Salió: no envió el formulario'], observado: ['', 'Salió: quedó observado'] }
}
const stateOf = r => (r.answer === 'sin_decidir' && r.has_letter ? ['is-ok', 'Fijo por carta'] : DETAIL[r.answer]?.[r.detail] ?? STATE[r.answer])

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
    formulario: [['Confirmados', r => r.answer === 'sigue'],
      ...[['Por revisar', 'por_revisar'], ['Observados', 'observado'], ['No enviaron', 'no_envio'], ['Sin confirmar', null]]
        .map(([name, detail]) => [name, r => r.answer === 'sin_confirmar' && r.detail === detail])
        .filter(([, test]) => rows.some(test))],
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

/* Confirmación final, un paso a la vez: decisiones de los alumnos, acceso al formulario, firmas, cierre y el Excel para
   el área que genera las órdenes de pago. `demand`: cursos con su mínimo; cambia en vivo y entonces se vuelve a consultar. */
export default function PaymentList({ period, demand, onPeriodChange }) {
  const [list, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)          // { name, responses }: solo en memoria, se pierde al salir
  const [stored, setStored] = useState(new Map()) // respuestas ya guardadas
  const [isLoaded, setIsLoaded] = useState(false) // sin saber si ya se guardaron no se ofrece subirlas
  const [saving, setSaving] = useState(false)
  const [reports, setReports] = useState(0)       // avisos de «Mis datos» sin atender: saldrían con el nombre anterior
  const fileRef = useRef(null)

  const load = () => getPaymentList(period.id).then(r => { setRows(r); setError(null) })
  const loadStored = () => getOrderData(period.id).then(d => { setStored(d); setIsLoaded(true) })
  useEffect(() => { if (period.payment_form_opened_at) loadStored().catch(e => setError(e.message)) }, [period.id, period.payment_form_opened_at])
  useEffect(() => { if (period.payment_form_opened_at && !period.payment_closed_at) getDataReports().then(r => setReports(r.length), () => {}) }, [period.id, period.payment_form_opened_at, period.payment_closed_at])
  // Lo que lee y arma los Excel se trae al entrar: si SICHA se actualiza después, la página abierta sigue funcionando
  useEffect(() => { import('write-excel-file/browser').catch(() => {}); import('read-excel-file/universal-single-thread').catch(() => {}) }, [])
  useEffect(() => {
    let alive = true
    getPaymentList(period.id).then(r => { if (alive) { setRows(r); setError(null) } }, e => alive && setError(e.message))
    return () => { alive = false }
  }, [period.id, demand])
  // Al vencer el plazo toca la revisión: se vuelve a dibujar
  const [, redraw] = useState(0)
  useEffect(() => {
    const wait = new Date(period.payment_closes_at ?? 0) - Date.now()
    if (wait <= 0 || wait > 86_400_000) return
    const t = setTimeout(() => redraw(n => n + 1), wait + 500)
    return () => clearTimeout(t)
  }, [period.payment_closes_at])
  // detail: no_envio | observado | por_revisar; null si todavía no se guardaron las respuestas
  const rows = useMemo(() => list && list.map(r => {
    const d = stored.get(r.student_id)
    return { ...r, detail: stored.size === 0 ? null : !d ? 'no_envio' : d.note ? 'observado' : 'por_revisar' }
  }), [list, stored])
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
  // Para la orden de pago: lo guardado o, si no se guardó nada, el Excel recién subido
  const dataOf = stored.size > 0 ? stored : match?.dataOf ?? null
  const noData = dataOf ? students.filter(s => s.courses.some(stays) && !dataOf.has(s.student_id)) : []
  const undecided = new Set(rows.filter(r => r.answer === 'sin_decidir' && !r.has_letter).map(r => r.student_id)).size
  const leaving = students.filter(s => s.courses.some(c => c.answer === 'sin_confirmar' && !c.has_letter))

  async function run(action) {
    setSaving(true); setError(null)
    try { await action(); return true } catch (e) { setError(/dynamically imported|importing a module/i.test(e.message) ? 'SICHA se actualizó mientras tenías esta página abierta. Recárgala con Ctrl+F5 y vuelve a subir el Excel.' : e.message) } finally { setSaving(false) }
  }
  const runAndReload = action => run(async () => { await action(); await onPeriodChange(); await load() })
  function pickFile(e) {
    const file = e.target.files[0]
    e.target.value = ''                           // para poder subir otra vez el mismo archivo
    if (file) run(async () => { const responses = await readResponses(file); setForm({ name: file.name, responses }) })
  }
  const download = (list, suffix = '') => run(async () => {
    const { default: writeExcelFile } = await import('write-excel-file/browser')
    await writeExcelFile(paymentSheets(withFormData(list, dataOf))).toFile(`orden-de-pago-${period.code}${suffix}.xlsx`.replace(/\s+/g, '-'))
  })
  const upload = (
    <>
      <input ref={fileRef} type="file" accept=".xlsx" hidden aria-label="Excel de respuestas" onChange={pickFile} />
      <Button size="sm" variant={form ? 'ghost' : 'primary'} disabled={saving} onClick={() => fileRef.current.click()}>{form ? 'Subir otro Excel' : 'Subir respuestas de Google'}</Button>
    </>
  )
  const howTo = 'En Google: Respuestas → Ver en Hojas de cálculo → Archivo → Descargar → Excel (.xlsx).'
  const fileNote = match && (
    <p className="admin__muted">
      {form.name}: {plural(form.responses.length, 'respuesta', 'respuestas')}.
      {match.unknown.length > 0 && <> {match.unknown.length === 1 ? 'Una no es de ningún alumno que siga' : `${match.unknown.length} no son de ningún alumno que siga`}: {match.unknown.join(', ')}.</>}
    </p>
  )
  const errorBox = error && <div className="alert alert--error" role="alert">{error}</div>

  if (phase === 'decidir') {
    return (
      <>
        {errorBox}
        <Card title="Paso 1 · Los alumnos deciden" actions={<Button size="sm" variant="ghost" disabled={saving} onClick={() => runAndReload(async () => {})}>Actualizar</Button>}>
          <p className="admin__muted" style={{ marginTop: 0 }}>
            {isDue ? 'El plazo venció y SICHA está cerrando la lista. Tarda hasta un minuto: pulsa «Actualizar».'
              : `Se cierra sola el ${shortDate(period.payment_closes_at)}: sale quien no respondió${undecided ? ` (hoy ${undecided === 1 ? 'falta 1 alumno' : `faltan ${undecided} alumnos`})` : ''} y se cierran los cursos bajo su mínimo que no tienen carta. Se avisa a los alumnos y a ti.`}
          </p>
          <CourseTable rows={rows} demand={demand} phase={phase} />
          {!isDue && <div className="pay-step"><DateField key={`date-${period.payment_closes_at}`} p={period} field="payment_closes_at" busy={saving} run={runAndReload} /></div>}
        </Card>
      </>
    )
  }

  const leavingText = [['no_envio', 'no envió el formulario', 'no enviaron el formulario'], ['observado', 'sigue observado', 'siguen observados'],
    ['por_revisar', 'falta revisar', 'faltan revisar'], [null, 'no tiene respuesta guardada', 'no tienen respuesta guardada']].map(([detail, one, many]) => {
    const who = leaving.filter(s => s.detail === detail)
    return who.length && `${who.length === 1 ? `Sale 1 alumno que ${one}` : `Salen ${who.length} alumnos que ${many}`}: ${who.map(s => prettyPersonName(s.student_name)).join(', ')}. `
  }).filter(Boolean).join('')
  const close = (
    <ConfirmButton label="Cerrar y fijar precios" yes="Sí, cerrar" disabled={saving}
      ask={`${leavingText}Los cursos que queden bajo su mínimo se cierran, salvo los que tienen carta, y el precio queda fijo. Se avisará a los alumnos. No se deshace.`}
      onConfirm={() => runAndReload(() => closePayment(period.id))} />
  )

  if (phase === 'preparar') {
    const canOpen = Boolean(period.payment_form_url) && isFuture(period.payment_closes_at)
    const missing = [!period.payment_form_url && 'guardar el enlace', !isFuture(period.payment_closes_at) && 'guardar hasta cuándo se envía'].filter(Boolean)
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
              {!canOpen && <span className="admin__muted">Para abrirlo falta {new Intl.ListFormat('es').format(missing)}.</span>}
            </div>
          )}
        </Card>
        <Card title="Cómo quedaron los cursos"><CourseTable rows={rows} demand={demand} phase={phase} /></Card>
      </>
    )
  }

  if (phase === 'formulario') {
    const isReviewed = students.some(s => s.approved)
    const pendingData = reports > 0 && (
      <div className="alert alert--warning"><span>
        <strong>{plural(reports, 'alumno avisó', 'alumnos avisaron')} un error en sus datos.</strong> {isDue ? 'Atiéndelo antes de enviar el Excel a la señorita' : 'Atiéndelo antes de que cierre el formulario'}: los nombres salen de ahí. <Link to="/admin/usuarios">Ver en Usuarios y roles</Link>
      </span></div>
    )
    const closing = (
      <>
        <CourseTable rows={rows} demand={demand} phase={phase} />
        <div className="pay-step">{close}</div>
      </>
    )
    if (!isDue) {
      return (
        <>
          {errorBox}
          <FormSteps period={period} current="formulario" />
          {pendingData}
          <Card title="Etapa 1 · Los alumnos llenan el formulario">
            <div className="pay-step" style={{ marginTop: 0 }}>
              <p>Cierra el <strong>{shortDate(period.payment_closes_at)}</strong>. Desde entonces podrás subir aquí las respuestas de Google, una sola vez. Pon la misma fecha en Google.</p>
            </div>
            <details className="pay-access">
              <summary>Fecha, correos con acceso y enlace del formulario</summary>
              <div className="pay-step">
                <DateField key={`date-${period.payment_closes_at}`} p={period} field="payment_closes_at" busy={saving} run={runAndReload} />
                <Emails students={students} />
                <PaymentFormLink key={`form-${period.payment_form_url}`} period={period} busy={saving}
                  onSave={url => runAndReload(() => updatePeriod(period.id, { payment_form_url: url }))} />
              </div>
            </details>
          </Card>
          <Card title="Cómo van los cursos"><CourseTable rows={rows} demand={demand} phase="preparar" /></Card>
        </>
      )
    }
    return (
      <>
        {errorBox}
        <FormSteps period={period} current={isReviewed ? 'cierre' : 'revision'} />
        {!isReviewed && pendingData}
        <Card title="Etapa 2 · Datos y revisión de la señorita">
          {isLoaded && <FormReview period={period} students={students} match={match} stored={stored} saving={saving} run={run} upload={upload} howTo={howTo} fileNote={fileNote}
            onSaveData={list => run(async () => { try { await saveOrderData(period.id, orderRows(list, match.dataOf)) } finally { await loadStored() } })}
            onReload={loadStored}
            onSave={list => run(async () => { try { await saveReview(period.id, list) } finally { await Promise.all([load(), loadStored()]) } })} />}
        </Card>
        {isReviewed ? (
          <Card title="Etapa 3 · Cerrar y sacar la orden de pago">
            <p className="admin__muted" style={{ marginTop: 0 }}>Al cerrar quedan solo los confirmados, el precio es fijo y podrás armar el Excel de la orden de pago.</p>
            {closing}
          </Card>
        ) : (
          <details className="pay-access"><summary>Cómo van los cursos, y cerrar sin confirmados</summary>{closing}</details>
        )}
      </>
    )
  }

  return (
    <>
      {errorBox}
      <Card title="Excel de la orden de pago" actions={isLoaded && stored.size === 0 && upload}>
        <p className="admin__muted" style={{ marginTop: 0 }}>
          La confirmación ya cerró: la lista y los precios son definitivos. {stored.size > 0 ? 'SICHA une los datos guardados con el curso y el monto de cada alumno.' : `Sube el Excel de respuestas y SICHA lo une con el curso y el monto de cada alumno. ${howTo}`}
        </p>
        {fileNote}
        {dataOf && (
          <>
            {noData.length > 0 && (
              <div className="alert alert--warning">
                <span><strong>{plural(noData.length, 'alumno no tiene', 'alumnos no tienen')} datos:</strong> {noData.map(r => prettyPersonName(r.student_name)).join(', ')}.
                {' '}Saldrán con las celdas vacías: complétalas antes de enviarlo.</span>
              </div>
            )}
            <Button disabled={saving || !final.length} onClick={() => download(final)}>Descargar Excel de orden de pago</Button>
            <p className="admin__muted">Trae una hoja con todos y una por curso, en el formato de la facultad. Es para la señorita que genera las órdenes de pago.</p>
          </>
        )}
        {stored.size > 0 && (
          <details className="pay-access">
            <summary>Corregir los datos de un alumno antes de descargarlo</summary>
            <OrderCorrections periodId={period.id} students={students} stored={stored} onSaved={loadStored} />
          </details>
        )}
        {stored.size > 0 && (
          <div className="pay-step">
            <p className="admin__muted">SICHA guarda el DNI, la dirección, el celular, el banco y el enlace del consentimiento de {plural(stored.size, 'alumno', 'alumnos')}. Bórralos cuando ya se hayan generado las órdenes.</p>
            <ConfirmButton variant="ghost" label="Borrar los datos personales" yes="Sí, borrar" disabled={saving}
              ask="Los alumnos dejan de ver «Mis datos de orden». Descarga antes el Excel: no se deshace."
              onConfirm={() => run(async () => { await clearOrderData(period.id); await loadStored() })} />
          </div>
        )}
      </Card>
      <Card title="Alumnos por curso"><CourseTable rows={rows} demand={demand} phase={phase} onDownload={dataOf && download} /></Card>
    </>
  )
}
