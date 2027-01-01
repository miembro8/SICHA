import { Fragment } from 'react'
import { prettyPersonName } from '../../shared/personName'
import { prettyCourseName } from '../../shared/courseName'
import ConfirmButton from './ConfirmButton'
import { CopyButton, nameList } from './Emails'
import FormNotice from './FormNotice'
import Group from './ReviewGroup'
import { shortDate } from './localDate'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

function People({ students, reasonsOf }) {
  return (
    <details className="pay-people">
      <summary>Ver lista</summary>
      <ul>
        {students.map(s => (
          <li key={s.student_id}>
            <strong>{prettyPersonName(s.student_name)}</strong> {s.student_code}
            {reasonsOf?.(s).map(r => <div key={r.title}><strong>{r.title}.</strong> {r.detail}</div>)}
          </li>
        ))}
      </ul>
    </details>
  )
}

/* Cuántos quedan en cada curso si salen estos alumnos. Con carta el alumno es fijo */
function courseChanges(students, out, demand) {
  const courses = new Map()
  for (const s of students) for (const c of s.courses) {
    const x = courses.get(c.course_id) ?? { ...c, name: prettyCourseName(c.course_name) || c.course_code, before: 0, after: 0 }
    x.before++
    if (c.has_letter || !out.has(s.student_id)) x.after++
    courses.set(c.course_id, x)
  }
  return [...courses.values()].map(c => ({ ...c, closes: !c.has_letter && c.after < (demand.find(d => d.course_id === c.course_id)?.min_interested ?? 0) }))
}

/* Etapas 1 y 2: se sube el Excel de Google, se avisa a cada alumno lo suyo y, vencida la fecha, salen los que faltan */
export default function FormCorrections({ period, stage, students, match, loadedAt, demand, saving, run, stored, onShowData, onClose, upload, howTo, fileNote }) {
  const until = period.payment_corrections_close_at
  const isOver = Boolean(until) && new Date(until) <= new Date()
  const sent = match ? students.filter(s => match.dataOf.has(s.student_id)) : []
  const odd = sent.filter(s => match.odd.has(s.student_id))
  const right = sent.filter(s => !match.odd.has(s.student_id))
  const notSent = match ? students.filter(s => !match.dataOf.has(s.student_id)) : []
  const pending = [...odd, ...notSent]
  const isShown = right.length === stored.size && right.every(s => {
    const a = stored.get(s.student_id), b = match.dataOf.get(s.student_id)
    return a && ['document_number', 'address', 'phone', 'bank'].every(k => a[k] === b[k])
  })
  // Sale de la lista quien no tiene carta en alguno de sus cursos
  const leaving = pending.filter(s => s.courses.some(c => !c.has_letter))
  const changes = courseChanges(students, new Set(pending.map(s => s.student_id)), demand)
  // Un Excel subido antes de la fecha no trae las últimas correcciones
  const isLast = Boolean(match) && isOver && loadedAt >= new Date(until)
  const canClose = stage === 'corregir' && Boolean(match) && (isLast || pending.length === 0)

  return (
    <div className="pay-step">
      <p className="admin__muted">
        {isOver ? <><strong>La fecha para corregir ya venció.</strong> Deja de aceptar respuestas en Google, descarga el último Excel y súbelo aquí. {howTo}</>
          : <>SICHA compara el código, los nombres y los apellidos con los de la cuenta que respondió. {howTo}</>}
      </p>
      {upload}
      {fileNote}
      {match && (
        <ul className="pay-review__groups">
          <Group tone="is-ok" count={right.length} title="Todo coincide">
            {right.length > 0 && (isShown ? '✓ Ya ven sus datos de orden.' : 'Verán sus datos de orden para confirmar que están bien.')}
          </Group>
          {odd.length > 0 && (
            <Group tone="is-pending" count={odd.length} title={odd.length === 1 ? 'Debe corregir' : 'Deben corregir'}>
              {!isOver && 'Verán qué dato no coincide y hasta cuándo pueden editarlo.'}
              <People students={odd} reasonsOf={s => match.odd.get(s.student_id)} />
            </Group>
          )}
          {notSent.length > 0 && (
            <Group tone="is-pending" count={notSent.length} title={notSent.length === 1 ? 'No envió' : 'No enviaron'}>
              {!isOver && (stage === 'enviar' ? 'Recibirán un recordatorio con la fecha.' : 'Recibirán el último aviso con la fecha límite.')}
              <People students={notSent} />
            </Group>
          )}
        </ul>
      )}

      {match && !isOver && (
        <>
          <FormNotice key={loadedAt.getTime()} period={period} odd={odd} notSent={notSent} right={isShown ? [] : right} saving={saving} run={run}
            tellOf={s => match.odd.get(s.student_id).map(r => `${r.title}. ${r.tell}`).join(' ')} onShowData={() => onShowData(right)} />
          {pending.length > 0 && (
            <>
              <div className="pay-copies">
                <CopyButton text={nameList(pending)} label="Copiar lista para WhatsApp" />
                {stage === 'corregir' && <CopyButton text={pending.map(s => s.email).join(', ')} label="Copiar correos para Google" />}
              </div>
              {stage === 'corregir' && <p className="admin__muted">En Google, deja solo esos {pending.length} correos con acceso y vuelve a aceptar respuestas. Cuando corrijan, descarga el Excel otra vez y súbelo aquí.</p>}
            </>
          )}
        </>
      )}

      {stage === 'corregir' && match && !canClose && (
        <p><strong>{isOver ? 'Este Excel es de antes de la fecha. Sube el último para cerrar las correcciones.'
          : until ? `Cerrarás las correcciones después del ${shortDate(until)}, con el último Excel.` : 'Antes de avisar, guarda hasta cuándo se corrige.'}</strong></p>
      )}
      {canClose && (
        <div className="pay-closing">
          <h4>Cerrar correcciones</h4>
          {leaving.length > 0 ? <p className="admin__muted">Quien no corrigió o no envió sale de la lista, y eso baja la demanda:</p>
            : <p className="admin__muted">{pending.length > 0 ? 'Los que faltan siguen por carta: nadie sale.' : 'Todos coinciden: nadie sale.'}</p>}
          {leaving.length > 0 && (
            <dl>
              {changes.map(c => (
                <Fragment key={c.course_id}>
                  <dt>{c.name}</dt>
                  <dd className={c.closes ? 'is-closing' : ''}>{c.before === c.after ? plural(c.after, 'alumno', 'alumnos') : `${c.before} → ${plural(c.after, 'alumno', 'alumnos')}`}, {c.closes ? 'se cierra' : 'sigue'}</dd>
                </Fragment>
              ))}
            </dl>
          )}
          <ConfirmButton disabled={saving} yes="Sí, cerrar"
            label={leaving.length === 0 ? 'Cerrar correcciones' : `Cerrar correcciones: ${leaving.length === 1 ? 'sale 1' : `salen ${leaving.length}`}`}
            ask={`${leaving.length ? `${leaving.length === 1 ? 'Sale' : 'Salen'}: ${leaving.map(s => prettyPersonName(s.student_name)).join(', ')}. Se les avisará. ` : ''}${changes.some(c => c.closes) ? `Se ${changes.filter(c => c.closes).length === 1 ? 'cierra' : 'cierran'}: ${changes.filter(c => c.closes).map(c => c.name).join(', ')}. ` : ''}Después ya nadie corrige y empieza la revisión de firmas. No se deshace.`}
            onConfirm={() => onClose(right, pending.map(s => s.student_id))} />
        </div>
      )}
    </div>
  )
}
