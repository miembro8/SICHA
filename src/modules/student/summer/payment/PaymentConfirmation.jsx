import { useEffect, useState } from 'react'
import { getMyPaymentCourses, getMyPaymentRecord, submitPayment } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Button from '../../../../components/Button'
import Spinner from '../../../../components/Spinner'
import LetterTag from '../../../../components/LetterTag'
import CourseTitle from '../../../../components/CourseTitle'
import { prettyCourseName } from '../../../../shared/courseName'
import { prettyPersonName } from '../../../../shared/personName'
import { useSummerDemand } from '../shared/useSummerDemand'
import { soles } from '../shared/price'
import SummerPlan from '../plan/SummerPlan'
import PaymentSummary from './PaymentSummary'

const fmt = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })

const FIELDS = [
  { name: 'document_number',  label: 'DNI', inputMode: 'numeric', maxLength: 12, hint: '8 dígitos. Si no tienes DNI, tu carné de extranjería.' },
  { name: 'first_names',      label: 'Nombres', autoComplete: 'given-name', maxLength: 80 },
  { name: 'paternal_surname', label: 'Apellido paterno', maxLength: 60 },
  { name: 'maternal_surname', label: 'Apellido materno', maxLength: 60, optional: true },
  { name: 'phone',            label: 'Celular', type: 'tel', autoComplete: 'tel-national', maxLength: 15 },
  { name: 'address',          label: 'Dirección', autoComplete: 'street-address', maxLength: 200, wide: true }
]

// Los mismos valores que acepta la base
const BANKS = ['BCP', 'Scotiabank']

/* La lista de la facultad trae nombres y luego los dos apellidos: se propone ese corte y el alumno lo corrige */
function guessNames(fullName) {
  const w = prettyPersonName(fullName).split(/\s+/).filter(Boolean)
  if (w.length < 3) return {}
  return { first_names: w.slice(0, -2).join(' '), paternal_surname: w.at(-2), maternal_surname: w.at(-1) }
}

function problem(form) {
  const doc = (form.document_number ?? '').replace(/[^0-9A-Za-z]/g, '')
  if (!/^(\d{8}|[0-9A-Za-z]{9,12})$/.test(doc)) return 'Revisa tu DNI: tiene 8 dígitos.'
  for (const f of FIELDS) if (!f.optional && !(form[f.name] ?? '').trim()) return `Falta tu ${f.label.toLowerCase()}.`
  if (!/^(51)?9\d{8}$/.test(form.phone.replace(/\D/g, ''))) return 'Revisa tu celular: son 9 dígitos y empieza con 9.'
  if (!BANKS.includes(form.bank)) return 'Elige en qué banco pagarás.'
  return null
}

/* Última etapa del verano. El alumno firma por WhatsApp, fuera de SICHA, que pagará el curso; el admin lo marca
   como confirmado y recién ahí llena los datos de su orden de pago. Antes de eso puede retirarse; no se agregan cursos. */
export default function PaymentConfirmation({ period, profile }) {
  const [courses, setCourses] = useState(null)
  const [form, setForm] = useState({})
  const [hasData, setHasData] = useState(false)
  const [leaving, setLeaving] = useState(null)   // course_id por el que se pregunta si se retira
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)
  const { rows: demand, reload: reloadDemand } = useSummerDemand(period.id)

  const loadCourses = () => getMyPaymentCourses(period.id).then(setCourses)
  async function load() {
    const [, rec] = await Promise.all([loadCourses(), getMyPaymentRecord(period.id, profile.id)])
    setForm(rec?.data ?? guessNames(profile.full_name))
    setHasData(Boolean(rec?.data))
  }
  useEffect(() => { load().catch(e => { setError(e.message); setCourses(c => c ?? []) }) }, [period.id, profile.id])

  if (!courses) return <Spinner label="Cargando tus cursos…" />
  if (courses.length === 0) return error ? <div className="alert alert--error">{error}</div> : <SummerPlan period={period} mode="result" />

  const isOpen = !period.payment_closed_at && period.payment_closes_at && new Date(period.payment_closes_at) > new Date()
  const demandOf = id => demand.find(d => d.course_id === id)
  const priceOf = id => demandOf(id)?.price_per_student
  const countOf = id => {
    const d = demandOf(id)
    return d && `${d.interested} alumnos, mínimo ${d.min_interested}`
  }
  // Lo más que podría costar: con menos alumnos que el mínimo el curso se cierra. Con carta no hay ese tope
  const maxPriceOf = c => {
    const d = demandOf(c.course_id)
    if (!d || c.has_letter || d.price_total == null || d.interested <= d.min_interested) return null
    return Number(d.price_total) / d.min_interested
  }
  const staying = courses.filter(c => c.keeps)
  const isReady = c => c.keeps && (c.confirmed || c.has_letter)   // ya puede llenar sus datos
  const canFill = staying.some(isReady)
  const waiting = staying.filter(c => !isReady(c))
  const total = staying.reduce((sum, c) => sum + Number(priceOf(c.course_id) ?? 0), 0)
  const nameOf = c => prettyCourseName(c.course_name) || c.course_code

  async function run(action, done) {
    setError(null); setMsg(null); setSaving(true)
    try {
      await action()
      reloadDemand()
      await loadCourses()
      setLeaving(null)
      setMsg(done)
    } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  // Solo cambia ese curso; lo escrito en el formulario se conserva
  const setKeeps = (c, keeps) => run(
    () => submitPayment(period.id, courses.filter(x => (x === c ? keeps : x.keeps)).map(x => x.course_id)),
    keeps ? `Volviste a ${nameOf(c)}.` : `Te retiraste de ${nameOf(c)}.`)

  function saveData() {
    const bad = problem(form)
    if (bad) { setMsg(null); setError(bad); return }
    run(async () => { await submitPayment(period.id, staying.map(c => c.course_id), form); setHasData(true) },
      'Listo: tus datos ya están en la lista para la orden de pago.')
  }

  if (!isOpen) {
    return (
      <div className="plan">
        <PaymentSummary courses={staying} priceOf={priceOf} isFinal={Boolean(period.payment_closed_at)} />
        {staying.length > 0 && <SummerPlan period={period} mode="result" />}
      </div>
    )
  }

  return (
    <div className="plan">
      <div className="alert alert--info">
        <strong>Confirmación final.</strong>{' '}
        {staying.length === 0 ? <>Te retiraste de tus cursos. Si cambias de idea, puedes volver</>
          : waiting.length > 0 ? <>Firma el consentimiento de pago que recibirás por WhatsApp y envíalo. Cuando estés confirmado, llena aquí tus datos. Tienes</>
          : hasData ? <>Ya terminaste. Puedes corregir tus datos</>
          : <>Ya puedes llenar tus datos para la orden de pago. Tienes</>} hasta el <strong>{fmt(period.payment_closes_at)}</strong>.
        {(waiting.length > 0 || (staying.length > 0 && !hasData)) && ' Si falta algo, sales de la lista del curso, salvo que tenga carta.'}
        {staying.length > 0 && ' Un curso que quede bajo su mínimo se cierra, salvo que tenga carta.'}
      </div>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {msg && <div className="alert alert--success" role="status">{msg}</div>}

      <div className="pay__grid">
        <Card title="1. Tu consentimiento de pago">
          {courses.map(c => (
            <div key={c.course_id} className="pay__course">
              <div className="pay__head">
                <CourseTitle name={c.course_name} code={c.course_code} extra={countOf(c.course_id)} />
                {c.keeps && priceOf(c.course_id) != null && <strong className="pay__price">{soles(priceOf(c.course_id))}</strong>}
              </div>
              {c.keeps && maxPriceOf(c) != null && <p className="u-muted pay__max">Precio de hoy. Lo máximo sería {soles(maxPriceOf(c))}.</p>}
              {!c.keeps ? (
                <div className="pay__status">
                  <span className="pay__pill">Te retiraste</span>
                  <Button variant="ghost" size="sm" disabled={saving} onClick={() => setKeeps(c, true)}>Volver al curso</Button>
                </div>
              ) : c.has_letter ? (
                <p className="pay__letter"><LetterTag>Se abre con carta</LetterTag> Tu lugar ya es fijo y no puedes retirarte. Solo llena tus datos.</p>
              ) : c.confirmed ? (
                <div className="pay__status"><span className="pay__pill is-ok">✓ Confirmado</span></div>
              ) : leaving === c.course_id ? (
                <div className="pay__leave" role="group" aria-label={`Retirarme de ${nameOf(c)}`}>
                  <span>¿Te retiras de este curso?</span>
                  <Button size="sm" disabled={saving} onClick={() => setKeeps(c, false)}>Sí, me retiro</Button>
                  <Button size="sm" variant="ghost" disabled={saving} onClick={() => setLeaving(null)}>Cancelar</Button>
                </div>
              ) : (
                <div className="pay__status">
                  <span className="pay__pill is-pending">Falta tu consentimiento firmado</span>
                  <Button variant="ghost" size="sm" disabled={saving} onClick={() => setLeaving(c.course_id)}>Me retiro</Button>
                </div>
              )}
            </div>
          ))}
          {staying.length > 1 && <div className="pay__final pay__total"><span>Total por ahora</span><strong>{soles(total)}</strong></div>}
          {staying.length > 0 && <p className="u-muted pay__note">
            {waiting.length > 0 && 'El tercio estudiantil te marca como confirmado cuando recibe la lista de Secretaría; desde ahí ya no puedes retirarte. '}
            El precio sube si otros alumnos salen y queda fijo cuando cierre este plazo.
          </p>}
        </Card>

        {staying.length > 0 && (
          <Card title="2. Tus datos para la orden de pago">
            {!canFill ? <p className="u-muted" style={{ margin: 0 }}>Se habilita cuando estés confirmado.</p> : (
              <>
                <div className="pay__fields">
                  {FIELDS.map(({ name, label, hint, optional, wide, ...input }) => (
                    <div key={name} className={`form-row ${wide ? 'is-wide' : ''}`}>
                      <label className="form-label" htmlFor={`pay-${name}`}>{label}{optional && <span className="u-muted"> (si tienes)</span>}</label>
                      <input id={`pay-${name}`} className="form-input" {...input} value={form[name] ?? ''} disabled={saving}
                        onChange={e => { setMsg(null); setForm(f => ({ ...f, [name]: e.target.value })) }} />
                      {hint && <span className="u-muted pay__hint">{hint}</span>}
                    </div>
                  ))}
                </div>
                <fieldset className="pay__bank" disabled={saving}>
                  <legend className="form-label">¿En qué banco pagarás?</legend>
                  <div className="commit-picker">
                    {BANKS.map(bank => (
                      <label key={bank} className={form.bank === bank ? 'is-on' : ''}>
                        <input type="radio" name="pay-bank" checked={form.bank === bank}
                          onChange={() => { setMsg(null); setForm(f => ({ ...f, bank })) }} />
                        {bank}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="pay__fixed"><span className="u-muted">Correo</span> {profile.email}<br />
                  <span className="u-muted">Escuela</span> {profile.schools?.name?.replace('Escuela Profesional de ', '')}</p>
                <p className="u-muted pay__note">Solo se usan para tu orden de pago. Los ven el tercio estudiantil y el área de la facultad que la genera.</p>
                <Button disabled={saving} onClick={saveData} style={{ width: '100%' }}>
                  {saving ? 'Guardando…' : hasData ? 'Guardar cambios' : 'Guardar mis datos'}
                </Button>
                {hasData && <p className="u-muted pay__note">Tus datos ya están guardados. Puedes corregirlos hasta el cierre.</p>}
              </>
            )}
          </Card>
        )}
      </div>
    </div>
  )
}
