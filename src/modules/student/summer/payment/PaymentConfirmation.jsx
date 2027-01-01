import { useCallback, useEffect, useState } from 'react'
import { decidePayment, getMyCourseGroups, getMyPaymentCourses } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import LetterTag from '../../../../components/LetterTag'
import CourseTitle from '../../../../components/CourseTitle'
import { dayName } from '../../../../shared/schedule/days'
import { prettyCourseName } from '../../../../shared/courseName'
import { formStage, isPast, paymentPhase } from '../../../../shared/paymentPhase'
import { useSummerDemand } from '../shared/useSummerDemand'
import { soles } from '../shared/price'
import GroupsNote from '../shared/GroupsNote'
import SummerPlan from '../plan/SummerPlan'
import OrderData from './OrderData'
import PaymentSummary from './PaymentSummary'

const fmt = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })
const namesOf = list => new Intl.ListFormat('es').format(list.map(c => prettyCourseName(c.course_name) || c.course_code))

const PILL = {
  sin_decidir: ['is-pending', 'Sin decidir'], confirmo: ['is-ok', '✓ Lo confirmaste'], sin_confirmar: ['is-pending', 'Falta revisar tu firma'],
  sigue: ['is-ok', '✓ Confirmado'], descarto: ['', 'Lo descartaste'], no_decidio: ['', 'Saliste: no respondiste a tiempo'],
  no_corrigio: ['', 'Saliste: no llegó tu formulario correcto'],
  no_respondio: ['', 'Saliste de la lista'], curso_cerrado: ['', 'Se cerró: no llegó al mínimo. No se te cobra']
}

function Status({ course, phase }) {
  const [tone, label] = phase === 'preparar' && course.answer === 'sin_confirmar' ? PILL.confirmo : PILL[course.answer]
  return <span className={`pay__pill ${tone}`}>{course.has_letter && phase !== 'formulario' ? '✓ Tu lugar es fijo' : label}</span>
}

/* Confirmar o descartar cada curso. Se envía una sola vez: por eso se pregunta antes */
function Decision({ courses, renderCourse, onSend }) {
  const [picks, setPicks] = useState({})          // course_id → 'confirmar' | 'descartar'
  const [asking, setAsking] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const choosable = courses.filter(c => !c.has_letter)
  const missing = choosable.filter(c => !picks[c.course_id])
  const kept = courses.filter(c => c.has_letter || picks[c.course_id] === 'confirmar')
  const dropped = choosable.filter(c => picks[c.course_id] === 'descartar')

  async function send() {
    setSending(true); setError(null)
    try { await onSend(kept.map(c => c.course_id)) } catch (e) { setError(e.message); setSending(false); setAsking(false) }
  }

  return (
    <Card title="¿Confirmas o descartas?">
      {courses.map(c => renderCourse(c, c.has_letter ? null : (
        <div className="commit-picker" role="radiogroup" aria-label={`¿Confirmas ${prettyCourseName(c.course_name)}?`}>
          {[['confirmar', 'Confirmar'], ['descartar', 'Descartar']].map(([value, label]) => (
            <label key={value} className={picks[c.course_id] === value ? 'is-on' : ''}>
              <input type="radio" name={`pay-${c.course_id}`} checked={picks[c.course_id] === value} disabled={sending}
                onChange={() => { setPicks(p => ({ ...p, [c.course_id]: value })); setAsking(false) }} />
              {label}
            </label>
          ))}
        </div>
      )))}
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {asking ? (
        <div className="pay__ask" role="group" aria-label="Enviar mi decisión">
          <strong>¿Seguro? Después no podrás cambiarlo.</strong>
          {kept.length > 0 && <p>Confirmas: {namesOf(kept)}. Te comprometes a enviar el formulario y pagar.</p>}
          {dropped.length > 0 && <p>Descartas: {namesOf(dropped)}. Sales de la lista.</p>}
          <div className="pay__ask-actions">
            <Button disabled={sending} onClick={send}>{sending ? 'Enviando…' : 'Sí, enviar'}</Button>
            <Button variant="ghost" disabled={sending} onClick={() => setAsking(false)}>Volver</Button>
          </div>
        </div>
      ) : (
        <Button style={{ width: '100%' }} disabled={missing.length > 0} onClick={() => setAsking(true)}>Enviar mi decisión</Button>
      )}
      <p className="u-muted pay__note">
        {missing.length > 0 ? 'Marca una opción en cada curso. ' : ''}La decisión se envía una sola vez.
      </p>
    </Card>
  )
}

/* Última etapa del verano. Primero el alumno confirma o descarta cada curso, una sola vez. Cuando el admin ve qué cursos
   llegan al mínimo, quienes siguen envían un formulario de Google con sus datos y su consentimiento de pago firmado. */
export default function PaymentConfirmation({ period, checkStage }) {
  const [courses, setCourses] = useState(null)
  const [groups, setGroups] = useState(new Map())  // docente y horario por curso: ya son definitivos
  const [error, setError] = useState(null)
  const { rows: demand } = useSummerDemand(period.id)

  const load = useCallback(() => getMyPaymentCourses(period.id).then(setCourses), [period.id])
  useEffect(() => { load().catch(e => { setError(e.message); setCourses([]) }) }, [load, period.payment_decisions_closed_at, period.payment_form_opened_at])

  useEffect(() => { getMyCourseGroups(period.id).then(setGroups, () => {}) }, [period.id])

  if (!courses) return <Spinner label="Cargando tus cursos…" />
  if (courses.length === 0) return error ? <div className="alert alert--error">{error}</div> : <SummerPlan period={period} mode="result" />

  const demandOf = id => demand.find(d => d.course_id === id)
  const priceOf = id => demandOf(id)?.price_per_student
  const staying = courses.filter(c => c.keeps)
  const phase = paymentPhase(period)
  if (phase === 'cerrada') {
    return (
      <div className="plan">
        <PaymentSummary courses={staying} priceOf={priceOf} />
        {staying.length > 0 && <OrderData periodId={period.id} />}
        {staying.length > 0 && <SummerPlan period={period} mode="result" />}
      </div>
    )
  }

  const isOpen = Boolean(period.payment_closes_at) && !isPast(period.payment_closes_at)
  // Lo más que podría costar: con menos alumnos que el mínimo el curso se cierra. Con carta no hay ese tope
  const maxPriceOf = c => {
    const d = demandOf(c.course_id)
    if (!d || c.has_letter || d.price_total == null || d.interested <= d.min_interested) return null
    return Number(d.price_total) / d.min_interested
  }
  // En esta etapa nadie se suma: si ya bajó del mínimo y no tiene carta, se cierra seguro
  const isClosing = c => {
    const d = demandOf(c.course_id)
    return phase === 'decidir' && c.keeps && !c.has_letter && Boolean(d) && d.interested < d.min_interested
  }
  const countOf = id => {
    const d = demandOf(id)
    return d && `${d.interested} alumnos, mínimo ${d.min_interested}`
  }
  const renderCourse = (c, control) => (
    <div key={c.course_id} className="pay__course">
      <div className="pay__head">
        <CourseTitle name={c.course_name} code={c.course_code} extra={c.keeps ? countOf(c.course_id) : undefined} />
        {c.keeps && !isClosing(c) && priceOf(c.course_id) != null && <strong className="pay__price">{soles(priceOf(c.course_id))}</strong>}
      </div>
      {c.keeps && <GroupsNote teachers={(groups.get(c.course_id) ?? []).map(g => g.teacher_name)} />}
      {c.keeps && (groups.get(c.course_id) ?? []).map(g => (
        <div key={g.key} className="pay__group">
          <strong>{g.teacher_name || 'Docente por confirmar'}</strong>{g.label && g.label !== g.teacher_name && ` · ${g.label}`}
          {g.slots.map((s, i) => <div key={i}>{dayName(s.day_of_week)} {s.start_time}–{s.end_time}{s.classroom_name ? ` · ${s.classroom_name}` : ''}</div>)}
        </div>
      ))}
      {c.keeps && maxPriceOf(c) != null && <p className="u-muted pay__max">Precio de hoy. Lo máximo sería {soles(maxPriceOf(c))}.</p>}
      {isClosing(c) && (
        <div className="alert alert--warning pay__closing"><span>
          <strong>Quedó bajo el mínimo.</strong> Se cerrará {isOpen ? `el ${fmt(period.payment_closes_at)}` : 'en un momento'} y no se te cobrará.
        </span></div>
      )}
      {control ?? (
        <div className="pay__status">
          <Status course={c} phase={phase} />
          {c.has_letter && c.keeps && <LetterTag>Se abre con carta</LetterTag>}
        </div>
      )}
    </div>
  )

  const isPending = phase === 'decidir' && staying.some(c => c.answer === 'sin_decidir' && !c.has_letter)
  const isApproved = staying.length > 0 && staying.every(c => c.answer === 'sigue')
  const canDecide = isPending && isOpen
  const needsForm = phase === 'formulario' && staying.length > 0 && !isApproved
  const stage = phase === 'formulario' ? formStage(period) : null
  const fixBy = period.payment_corrections_close_at && !isPast(period.payment_corrections_close_at) ? <strong>{fmt(period.payment_corrections_close_at)}</strong> : null
  const canFix = stage === 'corregir' && Boolean(fixBy)
  const until = isOpen && <strong>{fmt(period.payment_closes_at)}</strong>
  const going = staying.filter(c => !isClosing(c))
  const total = going.reduce((sum, c) => sum + Number(priceOf(c.course_id) ?? 0), 0)

  const message = staying.length === 0 ? <><strong>No llevas cursos este verano.</strong> No tienes que llenar ningún formulario.</>
    : canDecide ? <><strong>Decide tus cursos</strong> hasta el {until}. Si no respondes, sales de la lista.</>
    : isPending ? <><strong>El plazo para decidir venció.</strong> SICHA está cerrando la lista: en un momento verás el resultado.</>
    : going.length === 0 ? <><strong>Tu decisión ya está enviada.</strong> Tus cursos quedaron bajo el mínimo, así que no tendrás que llenar ningún formulario.</>
    : phase !== 'formulario' ? <><strong>{staying.every(c => c.has_letter) ? 'Tu lugar es fijo.' : 'Tu decisión ya está enviada.'}</strong> SICHA te avisará cuando puedas llenar tu formulario.</>
    : isApproved ? <><strong>Ya estás confirmado.</strong> No tienes que hacer nada más.</>
    : isOpen ? <><strong>Ya puedes llenar tu formulario</strong> hasta el {until}.{staying.some(c => !c.has_letter) && ' Si no lo envías, sales de la lista.'}{fixBy && <> Si algo no coincide, podrás corregirlo hasta el {fixBy}.</>}</>
    : canFix ? <><strong>¿Te avisamos que falta o que no coincide algo?</strong> Tienes hasta el {fixBy} para corregir o enviar tu formulario. Después sales de la lista. Si no recibiste ningún aviso, no tienes que hacer nada.</>
    : stage === 'firmas' ? <><strong>Tu formulario está en revisión.</strong> Se está comparando tu documento firmado con tus datos. SICHA te avisará.</>
    : <><strong>El plazo para enviar el formulario venció.</strong> El tercio estudiantil está revisando los que llegaron a tiempo.</>

  return (
    <div className="plan">
      <div className="alert alert--info"><span>{message}</span></div>

      <div className="pay__grid">
        {canDecide ? (
          <Decision courses={staying} renderCourse={renderCourse}
            onSend={async keep => { if (!await checkStage()) return; await decidePayment(period.id, keep); await load() }} />
        ) : (
          <Card title={phase === 'formulario' && staying.length > 0 ? (staying.length > 1 ? 'Los cursos que pagarás' : 'El curso que pagarás') : 'Tus cursos'}>
            {courses.map(c => renderCourse(c))}
            {staying.length > 1 && going.length > 0 && <div className="pay__final pay__total"><span>Total por ahora{going.length < staying.length && ' (sin el curso que se cerrará)'}</span><strong>{soles(total)}</strong></div>}
            {staying.length > 0 && <p className="u-muted pay__note">
              El precio sube si otros alumnos salen y queda fijo cuando cierre la confirmación.
              {staying.some(c => !c.has_letter) && ' Un curso que quede bajo su mínimo se cierra.'}
            </p>}
          </Card>
        )}

        {needsForm && (isOpen || canFix) ? (
          <Card title="Tu formulario">
            <p className="pay__form">Tus datos y tu consentimiento firmado, en un solo envío. Entra con tu correo <strong>UNI</strong>, el mismo con el que entras a SICHA.</p>
            {period.payment_form_url
              ? <a className="btn btn--primary btn--md pay__open" href={period.payment_form_url} target="_blank" rel="noopener noreferrer">Abrir el formulario ↗</a>
              : <p className="u-muted">El enlace todavía no está disponible. Vuelve en un momento.</p>}
            <p className="u-muted pay__note">{canFix ? 'Para corregir, entra al mismo enlace y edita tu respuesta. En la campanita dice qué dato no coincide.' : 'Si te equivocaste, puedes editar tu respuesta hasta que cierre. ¿Ya lo enviaste? Cuando se revise tu firma, aquí dirá «Confirmado».'}</p>
          </Card>
        ) : going.length > 0 && phase !== 'formulario' && !isPending && (
          <Card title="Tu formulario">
            <p className="pay__form">
              {phase === 'decidir'
                ? <>Se abre después de que todos decidan{until && <> (hasta el {until})</>}, cuando se sepa qué cursos llegan al mínimo.</>
                : 'Ya se sabe qué cursos siguen. El formulario se abre pronto.'}
              {' '}Ahí enviarás tus datos y tu consentimiento de pago firmado.
            </p>
          </Card>
        )}
        {phase === 'formulario' && staying.length > 0 && <OrderData periodId={period.id} />}
      </div>
    </div>
  )
}
