import { useEffect, useState } from 'react'
import { getMyPaymentCourses } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import Spinner from '../../../../components/Spinner'
import LetterTag from '../../../../components/LetterTag'
import CourseTitle from '../../../../components/CourseTitle'
import { useSummerDemand } from '../shared/useSummerDemand'
import { soles } from '../shared/price'
import SummerPlan from '../plan/SummerPlan'
import PaymentSummary from './PaymentSummary'

const fmt = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })

/* Última etapa del verano. El alumno envía un formulario de Google con sus datos y su consentimiento de pago firmado,
   y el admin lo marca como confirmado. En SICHA solo mira: no se retira ni cambia cursos. */
export default function PaymentConfirmation({ period }) {
  const [courses, setCourses] = useState(null)
  const [error, setError] = useState(null)
  const { rows: demand } = useSummerDemand(period.id)

  useEffect(() => {
    let alive = true
    getMyPaymentCourses(period.id).then(c => alive && setCourses(c), e => { if (alive) { setError(e.message); setCourses([]) } })
    return () => { alive = false }
  }, [period.id])

  if (!courses) return <Spinner label="Cargando tus cursos…" />
  if (courses.length === 0) return error ? <div className="alert alert--error">{error}</div> : <SummerPlan period={period} mode="result" />

  const demandOf = id => demand.find(d => d.course_id === id)
  const priceOf = id => demandOf(id)?.price_per_student
  const staying = courses.filter(c => c.keeps)
  if (period.payment_closed_at) {
    return (
      <div className="plan">
        <PaymentSummary courses={staying} priceOf={priceOf} isFinal />
        {staying.length > 0 && <SummerPlan period={period} mode="result" />}
      </div>
    )
  }

  // Lo más que podría costar: con menos alumnos que el mínimo el curso se cierra. Con carta no hay ese tope
  const maxPriceOf = c => {
    const d = demandOf(c.course_id)
    if (!d || c.has_letter || d.price_total == null || d.interested <= d.min_interested) return null
    return Number(d.price_total) / d.min_interested
  }
  const countOf = id => {
    const d = demandOf(id)
    return d && `${d.interested} alumnos, mínimo ${d.min_interested}`
  }
  const isOpen = Boolean(period.payment_closes_at) && new Date(period.payment_closes_at) > new Date()
  const waiting = staying.filter(c => !c.confirmed)
  const total = staying.reduce((sum, c) => sum + Number(priceOf(c.course_id) ?? 0), 0)

  return (
    <div className="plan">
      <div className="alert alert--info">
        <span>
          <strong>Confirmación final.</strong>{' '}
          {waiting.length === 0 ? 'Ya estás confirmado. No tienes que hacer nada más.'
            : isOpen ? <>
              Envía el formulario con tus datos y tu consentimiento de pago firmado hasta el <strong>{fmt(period.payment_closes_at)}</strong>.
              {waiting.some(c => !c.has_letter) && ' Si no lo envías, sales de la lista del curso.'}
            </>
            : 'El plazo para enviar el formulario venció. El tercio estudiantil está revisando los que llegaron a tiempo.'}
        </span>
      </div>

      <div className="pay__grid">
        <Card title={waiting.length > 0 && isOpen ? '1. Los cursos que pagarás' : 'Los cursos que pagarás'}>
          {staying.map(c => (
            <div key={c.course_id} className="pay__course">
              <div className="pay__head">
                <CourseTitle name={c.course_name} code={c.course_code} extra={countOf(c.course_id)} />
                {priceOf(c.course_id) != null && <strong className="pay__price">{soles(priceOf(c.course_id))}</strong>}
              </div>
              {maxPriceOf(c) != null && <p className="u-muted pay__max">Precio de hoy. Lo máximo sería {soles(maxPriceOf(c))}.</p>}
              <div className="pay__status">
                <span className={`pay__pill ${c.confirmed ? 'is-ok' : 'is-pending'}`}>{c.confirmed ? '✓ Confirmado' : 'Sin confirmar'}</span>
                {c.has_letter && <LetterTag>Se abre con carta: tu lugar es fijo</LetterTag>}
              </div>
            </div>
          ))}
          {staying.length > 1 && <div className="pay__final pay__total"><span>Total por ahora</span><strong>{soles(total)}</strong></div>}
          <p className="u-muted pay__note">
            El precio sube si otros alumnos no se confirman y queda fijo cuando cierre la confirmación.
            {waiting.some(c => !c.has_letter) && ' Un curso que quede bajo su mínimo se cierra.'}
          </p>
        </Card>

        {waiting.length > 0 && isOpen && (
          <Card title="2. Tu formulario">
            <p className="pay__form">Es un solo envío: tus datos y el consentimiento firmado. Entra con tu correo <strong>@uni.pe</strong>.</p>
            {period.payment_form_url
              ? <a className="btn btn--primary btn--md pay__open" href={period.payment_form_url} target="_blank" rel="noopener noreferrer">Abrir el formulario ↗</a>
              : <p className="u-muted">El enlace todavía no está disponible. Vuelve en un momento.</p>}
            <p className="u-muted pay__note">
              ¿Ya lo enviaste? El tercio estudiantil lo revisa y te confirma aquí. Si no quieres llevar un curso, no lo marques en el formulario.
            </p>
          </Card>
        )}
      </div>
    </div>
  )
}
