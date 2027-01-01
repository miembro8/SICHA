import { useMemo, useRef, useState } from 'react'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import ConfirmButton from './ConfirmButton'
import Group from './ReviewGroup'
import { matchReview, readReview, reviewWorkbook } from './reviewExcel'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const names = list => list.map(({ s, why }) => prettyPersonName(s.student_name) + (why ? `: ${why}` : '')).join('. ')

/* Etapa 3: la señorita compara las firmas con los datos en un Excel, y con ese mismo Excel se aprueban juntos */
export default function SignatureReview({ period, students, match, saving, run, onApprove, upload, howTo, fileNote }) {
  const [review, setReview] = useState(null)      // { name, rows }: solo en memoria
  const fileRef = useRef(null)

  const toReview = match ? students.filter(s => match.dataOf.has(s.student_id) && !match.odd.has(s.student_id)) : []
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
        <h4>Descarga el Excel para la señorita</h4>
        <p className="admin__muted">
          Trae los datos de cada alumno y el enlace a su documento firmado. Ella los compara y llena las dos columnas amarillas: «Sí» o «No», y el motivo si es «No».
          Necesita acceso a la carpeta de Drive.
        </p>
        {match
          ? <Button size="sm" variant="ghost" disabled={saving || toReview.length === 0} onClick={download}>Descargar Excel con {plural(toReview.length, 'alumno', 'alumnos')}</Button>
          : <><p>Para armarlo, sube otra vez el último Excel de Google. {howTo}</p>{upload}</>}
        {fileNote}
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
