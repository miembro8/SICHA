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

/* Última decisión del verano: seguir (y llenar los datos de la orden de pago) o retirarse. No se agregan cursos. */
export default function PaymentConfirmation({ period, profile }) {
  const [courses, setCourses] = useState(null)
  const [keeps, setKeeps] = useState({})
  const [form, setForm] = useState({})
  const [confirmedAt, setConfirmedAt] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)
  const { rows: demand, reload: reloadDemand } = useSummerDemand(period.id)

  async function load() {
    const [mine, rec] = await Promise.all([getMyPaymentCourses(period.id), getMyPaymentRecord(period.id, profile.id)])
    setCourses(mine)
    // Sin respuesta todavía, no se da nada por decidido
    setKeeps(rec?.confirmed_at ? Object.fromEntries(mine.map(c => [c.course_id, c.keeps])) : {})
    setForm(rec?.data ?? guessNames(profile.full_name))
    setConfirmedAt(rec?.confirmed_at ?? null)
  }
  useEffect(() => { load().catch(e => { setError(e.message); setCourses([]) }) }, [period.id, profile.id])

  if (!courses) return <Spinner label="Cargando tus cursos…" />
  if (courses.length === 0) return error ? <div className="alert alert--error">{error}</div> : <SummerPlan period={period} mode="result" />

  const isOpen = !period.payment_closed_at && period.payment_closes_at && new Date(period.payment_closes_at) > new Date()
  const priceOf = id => demand.find(d => d.course_id === id)?.price_per_student
  const countOf = id => {
    const d = demand.find(x => x.course_id === id)
    return d && `${d.interested} alumnos, mínimo ${d.min_interested}`
  }
  // Con carta el alumno es fijo: no elige, solo llena sus datos
  const isFixed = c => Boolean(demand.find(d => d.course_id === c.course_id)?.has_letter)
  const allFixed = courses.every(isFixed)
  const staying = courses.filter(c => (isOpen ? isFixed(c) || keeps[c.course_id] : c.keeps))
  const decided = courses.every(c => isFixed(c) || c.course_id in keeps)
  const total = staying.reduce((sum, c) => sum + Number(priceOf(c.course_id) ?? 0), 0)
  const nameOf = c => prettyCourseName(c.course_name) || c.course_code

  async function save() {
    setError(null); setMsg(null)
    const bad = staying.length > 0 && problem(form)
    if (bad) { setError(bad); return }
    setSaving(true)
    try {
      await submitPayment(period.id, staying.map(c => c.course_id), form)
      reloadDemand()
      await load()
      setMsg(staying.length ? 'Listo: tus datos ya están en la lista para la orden de pago.' : 'Te retiraste. Este verano no llevarás cursos.')
    } catch (e) { setError(e.message) } finally { setSaving(false) }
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
        <strong>Confirmación final.</strong> {allFixed
          ? <>Tu lugar ya es fijo por la carta. Llena tus datos para la orden de pago hasta el <strong>{fmt(period.payment_closes_at)}</strong>.</>
          : <>Decide si sigues en cada curso o te retiras; ya no se puede cambiar por otro. Tienes hasta el <strong>{fmt(period.payment_closes_at)}</strong>.
            {' '}Si no respondes, sales de la lista{courses.some(isFixed) ? ' de los cursos sin carta' : ''}. Al cerrar, un curso que quede bajo su mínimo de alumnos se cierra, salvo que tenga carta.</>}
      </div>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {msg && <div className="alert alert--success" role="status">{msg}</div>}

      <div className="pay__grid">
        <Card title="1. Tus cursos">
          {courses.map(c => (
            <div key={c.course_id} className="pay__course">
              <div className="pay__head">
                <CourseTitle name={c.course_name} code={c.course_code} extra={countOf(c.course_id)} />
                {priceOf(c.course_id) != null && <strong className="pay__price">{soles(priceOf(c.course_id))}</strong>}
              </div>
              {isFixed(c) ? (
                <p className="pay__letter"><LetterTag>Se abre con carta</LetterTag> Tu lugar ya es fijo y no puedes retirarte. Solo llena tus datos.</p>
              ) : <div className="commit-picker" role="radiogroup" aria-label={`¿Sigues en ${nameOf(c)}?`}>
                {[[true, 'Sigo en el curso'], [false, 'Me retiro']].map(([value, label]) => (
                  <label key={label} className={keeps[c.course_id] === value ? 'is-on' : ''}>
                    <input type="radio" name={`keep-${c.course_id}`} checked={keeps[c.course_id] === value} disabled={saving}
                      onChange={() => { setMsg(null); setKeeps(k => ({ ...k, [c.course_id]: value })) }} />
                    {label}
                  </label>
                ))}
              </div>}
            </div>
          ))}
          {staying.length > 0 && <div className="pay__final pay__total"><span>Total por ahora</span><strong>{soles(total)}</strong></div>}
          <p className="u-muted pay__note">{!allFixed && 'El precio sube si otros alumnos se retiran. '}El precio queda fijo cuando cierre este plazo.</p>
        </Card>

        <Card title={staying.length || !decided ? '2. Tus datos para la orden de pago' : '2. Guarda tu decisión'}>
          {(staying.length > 0 || !decided) && (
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
            </>
          )}
          <Button disabled={saving || !decided} onClick={save} style={{ width: '100%' }}>
            {saving ? 'Guardando…' : !decided ? 'Primero decide en cada curso' : staying.length ? 'Confirmar y guardar mis datos' : 'Retirarme de mis cursos'}
          </Button>
          {confirmedAt && <p className="u-muted pay__note">Respondiste el {fmt(confirmedAt)}. Puedes cambiarlo hasta el cierre.</p>}
        </Card>
      </div>
    </div>
  )
}
