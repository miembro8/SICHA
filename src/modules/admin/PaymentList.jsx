import CourseName from '../../components/CourseName'
import { useEffect, useState } from 'react'
import { getPaymentList } from '../../services/admin.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import LetterTag from '../../components/LetterTag'
import { prettyPersonName } from '../../shared/personName'
import { soles } from '../student/summer/shared/price'
import { paymentSheets } from './paymentExcel'
import { shortDate } from './localDate'

const ANSWER = { sigue: 'Sigue', falta: 'Falta responder', se_retiro: 'Se retiró', no_respondio: 'No respondió', curso_cerrado: 'El curso se cerró' }

async function download(period, rows, suffix) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(paymentSheets(period.name, rows)).toFile(`orden-de-pago-${period.code}${suffix}.xlsx`.replace(/\s+/g, '-'))
}

/* Alumnos que siguen en cada curso, con el Excel para el área que genera las órdenes de pago.
   `demand`: cursos con su mínimo; cambia en vivo y entonces se vuelve a consultar. */
export default function PaymentList({ period, demand }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    getPaymentList(period.id).then(r => { if (alive) { setRows(r); setError(null) } }, e => alive && setError(e.message))
    return () => { alive = false }
  }, [period.id, demand])

  if (error) return <div className="alert alert--error">{error}</div>
  if (!rows?.length) return null

  const isClosed = Boolean(period.payment_closed_at)
  // Con carta el alumno es fijo: al cerrar va en el Excel aunque no haya llenado sus datos
  const stays = r => r.answer === 'sigue' || (isClosed && r.answer === 'falta')
  const answerText = r => (isClosed && r.answer === 'falta' ? 'Faltan datos' : ANSWER[r.answer])
  const ready = rows.filter(stays)
  const incomplete = isClosed ? rows.filter(r => r.answer === 'falta') : []
  const courses = [...new Map(rows.map(r => [r.course_id, r])).values()]
  const save = (list, suffix = '') => download(period, list, suffix).catch(e => setError(e.message))

  return (
    <Card title="Lista para la orden de pago"
      actions={<Button size="sm" disabled={!ready.length} onClick={() => save(ready)}>Descargar Excel completo</Button>}>
      <p className="admin__muted" style={{ marginTop: 0 }}>
        {isClosed
          ? 'La confirmación ya cerró: la lista y los precios son definitivos. Envía el Excel al área que genera las órdenes de pago.'
          : `Los alumnos responden hasta el ${shortDate(period.payment_closes_at)}. Hasta el cierre, la lista y los precios pueden cambiar. Al cerrar, salen quienes no respondieron y se cierra el curso que quede bajo su mínimo. En un curso con carta, los alumnos son fijos y no se cierra.`}
        {' '}El Excel trae una hoja con todos y una por curso.
      </p>
      {incomplete.length > 0 && (
        <div className="alert alert--warning">
          <strong>Faltan datos de {new Set(incomplete.map(r => r.student_id)).size === 1 ? 'un alumno fijo' : `${new Set(incomplete.map(r => r.student_id)).size} alumnos fijos`} por carta.</strong>
          {' '}En el Excel salen con las celdas vacías: pídeles sus datos y complétalas antes de enviarlo.
        </div>
      )}
      <div className="admin__table">
        <table className="tbl">
          <thead><tr><th>Curso</th><th>Siguen</th><th>Mínimo</th><th>{isClosed ? 'No respondieron' : 'Faltan responder'}</th><th>Se retiraron</th><th>Precio por alumno</th><th></th></tr></thead>
          <tbody>
            {courses.map(c => {
              const mine = rows.filter(r => r.course_id === c.course_id)
              const count = a => mine.filter(r => r.answer === a).length
              const isDropped = count('curso_cerrado') > 0
              const { min_interested: min, has_letter: hasLetter } = demand.find(d => d.course_id === c.course_id) ?? {}
              const staying = mine.filter(stays).length
              const price = mine.find(r => r.amount != null)?.amount
              return (
                <tr key={c.course_id}>
                  <td>
                    <strong><CourseName name={c.course_name} code={c.course_code} /></strong> {hasLetter && <LetterTag />}<div className="admin__muted">{c.course_code}</div>
                    {isDropped && <span className="admin__state">Se cerró: quedó bajo el mínimo</span>}
                    <details className="pay-students">
                      <summary>Ver alumnos</summary>
                      <ul>{mine.map(r => <li key={r.student_id}>{prettyPersonName(r.student_name)} <span className="admin__muted">{r.student_code} · {answerText(r)}</span></li>)}</ul>
                    </details>
                  </td>
                  <td data-label="Siguen"><strong style={{ color: staying >= min || (hasLetter && isClosed) ? 'var(--c-success)' : undefined }}>{isDropped ? '—' : staying}</strong></td>
                  <td data-label="Mínimo">{min}</td>
                  <td data-label={isClosed ? 'No respondieron' : 'Faltan responder'}>{isDropped ? '—' : count(isClosed ? 'no_respondio' : 'falta')}</td>
                  <td data-label="Se retiraron">{isDropped ? '—' : count('se_retiro')}</td>
                  <td data-label="Precio por alumno">{price != null ? soles(price) : '—'}</td>
                  <td>
                    <Button size="sm" variant="ghost" disabled={!staying}
                      onClick={() => save(mine.filter(stays), `-${c.course_code}`)}>Solo este curso</Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
