import { useMemo, useRef, useState } from 'react'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import ConfirmButton from './ConfirmButton'
import Emails, { NameList } from './Emails'
import FormNotice from './FormNotice'
import { matchReview, readReview, reviewWorkbook } from './reviewExcel'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const names = list => list.map(({ s, why }) => prettyPersonName(s.student_name) + (why ? `: ${why}` : '')).join('. ')

function Group({ tone, count, title, children }) {
  return (
    <li className={tone}>
      <strong className="pay-review__count">{count}</strong>
      <div><strong>{title}</strong>{children && <div className="admin__muted">{children}</div>}</div>
    </li>
  )
}

/* Del Excel de Google a los confirmados: a quien no coincide se le pide corregir, la señorita marca los demás en un Excel
   y con ese mismo Excel se aprueban juntos. */
export default function FormReview({ period, students, match, saving, run, onApprove, onShowData, stored, upload, howTo, fileNote }) {
  const [review, setReview] = useState(null)      // { name, rows }: solo en memoria
  const fileRef = useRef(null)

  const sent = students.filter(s => match?.dataOf.has(s.student_id))
  const odd = sent.filter(s => match.odd.has(s.student_id))
  const toReview = sent.filter(s => !match.odd.has(s.student_id))
  const isShown = Boolean(match) && toReview.length === stored.size && toReview.every(s => {
    const a = stored.get(s.student_id), b = match.dataOf.get(s.student_id)
    return a && ['document_number', 'address', 'phone', 'bank'].every(k => a[k] === b[k])
  })
  const oddNote = odd.length > 0 && <span className="admin__muted">{odd.length === 1 ? 'No incluye al que debe corregir' : `No incluye a los ${odd.length} que deben corregir`}. Espera sus correcciones antes de seguir.</span>
  const notSent = match ? students.filter(s => !match.dataOf.has(s.student_id)) : []
  const result = useMemo(() => review && matchReview(review.rows, students, match), [review, students, match])
  const mustFix = ({ s }) => Boolean(match?.odd.has(s.student_id))
  const fresh = (result?.confirmed ?? []).filter(x => !x.s.approved && !mustFix(x))
  const undo = [...(result?.rejected ?? []), ...(result?.absent ?? [])].filter(x => x.s.approved)

  const download = () => run(async () => {
    const { default: writeExcelFile } = await import('write-excel-file/browser')
    await writeExcelFile(...reviewWorkbook(toReview, match.dataOf)).toFile(`revision-${period.code}.xlsx`.replace(/\s+/g, '-'))
  })
  function pickFile(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) run(async () => { const rows = await readReview(file); setReview({ name: file.name, rows }) })
  }

  return (
    <ol className="pay-review">
      <li>
        <h4>Sube el Excel de Google</h4>
        <p className="admin__muted">SICHA compara el código, los nombres y los apellidos con los de la cuenta que respondió. {howTo}</p>
        {upload}
        {fileNote}
        {match && (
          <ul className="pay-review__groups">
            <Group tone="is-ok" count={sent.length - odd.length} title="Todo coincide" />
            {odd.length > 0 && <Group tone="is-pending" count={odd.length} title={odd.length === 1 ? 'Debe corregir su respuesta' : 'Deben corregir su respuesta'}>No pasan a los pasos siguientes hasta que corrijan. Quien no corrija sale cuando cierres, salvo que siga por carta.</Group>}
            {odd.map(s => (
              <li key={s.student_id} className="is-pending pay-review__odd">
                <span />
                <div>
                  <strong>{prettyPersonName(s.student_name)}</strong> <span className="admin__muted">{s.student_code}</span>
                  {match.odd.get(s.student_id).map(r => <div key={r.title} className="admin__muted"><strong>{r.title}.</strong> {r.detail}</div>)}
                  {match.dataOf.get(s.student_id).fileUrl && <a href={match.dataOf.get(s.student_id).fileUrl} target="_blank" rel="noopener noreferrer">Ver consentimiento ↗</a>}
                </div>
              </li>
            ))}
            {notSent.length > 0 && <Group count={notSent.length} title={notSent.length === 1 ? 'No envió el formulario' : 'No enviaron el formulario'}>Puedes avisarles. Si no quieren enviarlo, no hagas nada: salen cuando cierres, salvo que sigan por carta.</Group>}
          </ul>
        )}
        {odd.length > 0 && (
          <details className="pay-access">
            <summary>Deben corregir su respuesta ({odd.length}): acceso y avisos</summary>
            <div className="pay-step">
              <p>1. En Google, pon estos correos como únicos con acceso y vuelve a aceptar respuestas.</p>
              <Emails students={odd} />
              <p>2. Avísales que editen su respuesta. En SICHA cada uno verá qué dato no coincide.</p>
              <FormNotice period={period} kind="corregir" students={odd} saving={saving} run={run}
                detailOf={s => match.odd.get(s.student_id).map(r => `${r.title}. ${r.tell}`).join(' ')} />
              <p>También puedes pegar la lista en WhatsApp:</p>
              <NameList students={odd} />
              <p>3. Cuando corrijan, descarga el Excel de Google otra vez y súbelo aquí.</p>
            </div>
          </details>
        )}
        {notSent.length > 0 && (
          <details className="pay-access">
            <summary>No enviaron el formulario ({notSent.length}): avisos</summary>
            <div className="pay-step">
              <p>Avísales antes de que venza el plazo, para que todavía puedan enviarlo.</p>
              <FormNotice period={period} kind="falta" students={notSent} saving={saving} run={run} />
              <p>También puedes pegar la lista en WhatsApp:</p>
              <NameList students={notSent} />
            </div>
          </details>
        )}
      </li>

      <li>
        <h4>Muestra a cada alumno sus datos</h4>
        <p className="admin__muted">Cada uno verá en «Ciclo de verano» sus datos de orden, sin editarlos, y se le avisará. SICHA guarda el DNI, la dirección, el celular y el banco; solo los ven él y tú.</p>
        {match ? (
          <Button size="sm" variant="ghost" disabled={saving || toReview.length === 0 || isShown} onClick={() => onShowData(toReview)}>
            {isShown ? `✓ Ya los ven ${plural(stored.size, 'alumno', 'alumnos')}` : `${stored.size ? 'Actualizar los datos de' : 'Mostrar sus datos a'} ${plural(toReview.length, 'alumno', 'alumnos')}`}
          </Button>
        ) : stored.size > 0 && <p><strong>✓ Ya los ven {plural(stored.size, 'alumno', 'alumnos')}.</strong></p>}
        {oddNote}
      </li>

      <li>
        <h4>Descarga el Excel para la señorita</h4>
        <p className="admin__muted">
          Trae solo a los que pasan tu revisión, con el enlace a su consentimiento. Se llenan las dos columnas amarillas: «Sí» o «No», y el motivo si es «No».
          Para abrir los enlaces necesita acceso a la carpeta de Drive. El DNI se compara con el del documento firmado.
        </p>
        <Button size="sm" variant="ghost" disabled={saving || !match || toReview.length === 0} onClick={download}>
          {match ? `Descargar Excel con ${plural(toReview.length, 'alumno', 'alumnos')}` : 'Descargar Excel para la señorita'}
        </Button>
        {oddNote}
      </li>

      <li>
        <h4>Sube el mismo Excel cuando te lo devuelva</h4>
        <input ref={fileRef} type="file" accept=".xlsx" hidden aria-label="Excel revisado" onChange={pickFile} />
        <Button size="sm" variant={review ? 'ghost' : 'primary'} disabled={saving} onClick={() => fileRef.current.click()}>{review ? 'Subir otro Excel revisado' : 'Subir Excel revisado'}</Button>
        {result && (
          <>
            <p className="admin__muted">{review.name}: {plural(review.rows.length, 'alumno', 'alumnos')}.</p>
            <ul className="pay-review__groups">
              <Group tone="is-ok" count={result.confirmed.length} title={result.confirmed.length === 1 ? 'Confirmado' : 'Confirmados'}>
                Con «Sí» en el Excel.{fresh.length < result.confirmed.length && ` ${plural(result.confirmed.filter(x => x.s.approved).length, 'ya estaba aprobado', 'ya estaban aprobados')}.`}
                {result.confirmed.some(mustFix) && ` No se aprueban los que deben corregir: ${names(result.confirmed.filter(mustFix))}.`}
              </Group>
              {result.rejected.length > 0 && <Group tone="is-pending" count={result.rejected.length} title={result.rejected.length === 1 ? 'No confirmado' : 'No confirmados'}>{names(result.rejected)}.</Group>}
              {result.absent.length > 0 && (
                <Group count={result.absent.length} title={match ? (result.absent.length === 1 ? 'No envió el formulario' : 'No enviaron el formulario') : 'No están en el Excel'}>
                  {names(result.absent)}.{!match && ' No enviaron el formulario o no corrigieron su respuesta.'}
                </Group>
              )}
            </ul>
            {result.unknown.length > 0 && (
              <div className="alert alert--warning">
                <span><strong>{result.unknown.length === 1 ? '1 código del Excel no coincide con nadie' : `${result.unknown.length} códigos del Excel no coinciden con nadie`}:</strong> {result.unknown.join(', ')}. Revisa si {result.unknown.length === 1 ? 'está mal escrito' : 'están mal escritos'}.</span>
              </div>
            )}
            {fresh.length + undo.length > 0 ? (
              <ConfirmButton disabled={saving} yes={fresh.length ? 'Sí, aprobar' : 'Sí, quitar'}
                label={fresh.length ? `Aprobar ${fresh.length === 1 ? 'al confirmado' : `a los ${fresh.length}`}` : `Quitar ${plural(undo.length, 'aprobación', 'aprobaciones')}`}
                ask={`${fresh.length ? 'Se les avisará en SICHA que ya están confirmados. ' : ''}${undo.length ? `Se quita la aprobación a ${undo.map(x => prettyPersonName(x.s.student_name)).join(', ')}, porque en este Excel no ${undo.length === 1 ? 'está confirmado' : 'están confirmados'}. ` : ''}Los demás no salen todavía: salen cuando cierres.`}
                onConfirm={() => onApprove(fresh.map(x => x.s.student_id), undo.map(x => x.s.student_id))} />
            ) : <p><strong>✓ Las aprobaciones coinciden con este Excel.</strong> Ya puedes cerrar.</p>}
          </>
        )}
      </li>
    </ol>
  )
}
