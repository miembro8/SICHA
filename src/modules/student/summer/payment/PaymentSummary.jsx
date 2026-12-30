import CourseName from '../../../../components/CourseName'
import { useEffect, useState } from 'react'
import { getMyPaymentCourses } from '../../../../services/summer.service'
import Card from '../../../../components/Card'
import { useSummerDemand } from '../shared/useSummerDemand'
import { soles } from '../shared/price'

/* Cursos con los que el alumno se quedó y cuánto pagará por cada uno */
export default function PaymentSummary({ courses, priceOf, isFinal }) {
  const total = courses.reduce((sum, c) => sum + Number(priceOf(c.course_id) ?? 0), 0)
  return (
    <Card title="Tu confirmación final">
      {courses.length === 0 ? <p style={{ margin: 0 }}>No llevas cursos este verano.</p> : (
        <>
          <ul className="pay__final">
            {courses.map(c => (
              <li key={c.course_id}>
                <strong><CourseName name={c.course_name} code={c.course_code} /></strong>
                <span>{priceOf(c.course_id) != null && soles(priceOf(c.course_id))}</span>
              </li>
            ))}
            <li className="pay__total"><span>Total</span><strong>{soles(total)}</strong></li>
          </ul>
          <p className="u-muted" style={{ margin: '12px 0 0' }}>
            {isFinal
              ? 'El precio ya es definitivo. La facultad generará tu orden de pago con los datos que enviaste en el formulario.'
              : 'El plazo venció. El tercio estudiantil está revisando los formularios; después verás tu precio definitivo.'}
          </p>
        </>
      )}
    </Card>
  )
}

/* Con el horario guía ya publicado: solo si este verano tuvo confirmación final y el alumno siguió */
export function PublishedPayment({ period }) {
  const [courses, setCourses] = useState([])
  const { rows } = useSummerDemand(period.id)
  useEffect(() => {
    if (period.payment_closed_at) getMyPaymentCourses(period.id).then(c => setCourses(c.filter(x => x.keeps)), () => {})
  }, [period.id, period.payment_closed_at])
  if (courses.length === 0 || rows.length === 0) return null
  return <PaymentSummary courses={courses} priceOf={id => rows.find(r => r.course_id === id)?.price_per_student} isFinal />
}
