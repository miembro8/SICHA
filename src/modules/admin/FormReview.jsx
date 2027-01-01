import { useMemo, useRef, useState } from 'react'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import ConfirmButton from './ConfirmButton'
import Group from './ReviewGroup'
import { matchReview, readReview, reviewWorkbook } from './reviewExcel'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const names = list => list.map(({ s, why }) => prettyPersonName(s.student_name) + (why ? `: ${why}` : '')).join('. ').replace(/\.$/, '')

/* Una sola revisión: el Excel de Google sale combinado con los datos de SICHA, la señorita marca a cada alumno y el mismo
   Excel vuelve. onDownload guarda los datos de orden: la página puede recargarse mientras ella revisa */
export default function FormReview({ period, students, match, stored, saving, run, onDownload, onSave, upload, howTo, fileNote }) {
  const [review, setReview] = useState(null)      // { name, rows }: solo en memoria
  const fileRef = useRef(null)

  const sent = match ? students.filter(s => match.dataOf.has(s.student_id)) : []
  const notSent = match ? students.filter(s => !match.dataOf.has(s.student_id)) : []
  const odd = sent.filter(s => match.odd.has(s.student_id))
  const sentIds = match?.dataOf ?? stored
  const canUpload = stored.size > 0
  const result = useMemo(() => review && matchReview(review.rows, students, sentIds), [review, students, sentIds])
  const isSaved = Boolean(result) && result.confirmed.every(x => x.s.approved) && [...result.rejected, ...result.absent].every(x => !x.s.approved)
  const [savedName, setSavedName] = useState(null)

  const download = () => run(async () => {
    await onDownload(sent)
    const { default: writeExcelFile } = await import('write-excel-file/browser')
    await writeExcelFile(...reviewWorkbook(sent, match.dataOf)).toFile(`revision-${period.code}.xlsx`.replace(/\s+/g, '-'))
  })
  function pickFile(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) run(async () => { const rows = await readReview(file); setReview({ name: file.name, rows }); setSavedName(null) })
  }

  return (
    <ol className="pay-review">
      <li>
        <h4>Arma el Excel para la señorita</h4>
        <p className="admin__muted">Sube las respuestas de Google. SICHA las une con el nombre, el código y los cursos de cada alumno, por su correo UNI. {howTo}</p>
        {upload}
        {fileNote}
        {match && (
          <>
            <ul className="pay-review__groups">
              <Group tone="is-ok" count={sent.length} title={sent.length === 1 ? 'Envió el formulario' : 'Enviaron el formulario'}>
                {odd.length > 0 && <>Conviene avisarle a la señorita: {odd.map(s => `${prettyPersonName(s.student_name)}, ${match.odd.get(s.student_id)}`).join('. ')}.</>}
              </Group>
              {notSent.length > 0 && <Group count={notSent.length} title={notSent.length === 1 ? 'No envió' : 'No enviaron'}>{names(notSent.map(s => ({ s })))}. Salen cuando cierres, salvo que sigan por carta.</Group>}
            </ul>
            <Button disabled={saving || sent.length === 0} onClick={download}>Descargar Excel con {plural(sent.length, 'alumno', 'alumnos')}</Button>
            <p className="admin__muted">Al descargarlo, cada alumno ve en SICHA sus datos de orden, sin editarlos. La señorita necesita acceso a la carpeta de Drive para abrir los documentos firmados.</p>
          </>
        )}
        {!match && canUpload && <p><strong>✓ Ya lo armaste con {plural(stored.size, 'alumno', 'alumnos')}.</strong> Solo repítelo si necesitas descargarlo otra vez.</p>}
      </li>

      <li>
        <h4>Sube el mismo Excel cuando te lo devuelva</h4>
        <p className="admin__muted">Ella marca «Sí» o «No» en «¿Todo bien?» y escribe el motivo en «Observación».</p>
        <input ref={fileRef} type="file" accept=".xlsx" hidden aria-label="Excel revisado" onChange={pickFile} />
        <Button size="sm" variant={review || !canUpload ? 'ghost' : 'primary'} disabled={saving || !canUpload} onClick={() => fileRef.current.click()}>{review ? 'Subir otro Excel revisado' : 'Subir Excel revisado'}</Button>
        {result && (
          <>
            <p className="admin__muted">{review.name}: {plural(review.rows.length, 'alumno', 'alumnos')}.</p>
            <ul className="pay-review__groups">
              <Group tone="is-ok" count={result.confirmed.length} title={result.confirmed.length === 1 ? 'Confirmado' : 'Confirmados'} />
              {result.rejected.length > 0 && <Group tone="is-pending" count={result.rejected.length} title={result.rejected.length === 1 ? 'No confirmado' : 'No confirmados'}>{names(result.rejected)}. Salen cuando cierres, y cada uno verá su motivo.</Group>}
              {result.absent.length > 0 && <Group count={result.absent.length} title={result.absent.length === 1 ? 'No envió' : 'No enviaron'}>{names(result.absent)}.</Group>}
            </ul>
            {result.unknown.length > 0 && (
              <div className="alert alert--warning">
                <span><strong>{result.unknown.length === 1 ? '1 código del Excel no coincide con nadie' : `${result.unknown.length} códigos del Excel no coinciden con nadie`}:</strong> {result.unknown.join(', ')}. Revisa si {result.unknown.length === 1 ? 'está mal escrito' : 'están mal escritos'}.</span>
              </div>
            )}
            {isSaved && savedName === review.name ? <p><strong>✓ Revisión guardada.</strong> Ya puedes cerrar.</p> : (
              <ConfirmButton disabled={saving} yes="Sí, guardar"
                label={result.confirmed.length === 0 ? 'Guardar: nadie confirmado' : `Guardar: ${plural(result.confirmed.length, 'confirmado', 'confirmados')}`}
                ask="Se avisa a los confirmados. Los demás no salen todavía: salen cuando cierres. Si algo cambia, puedes subir otro Excel antes de cerrar."
                onConfirm={async () => {
                  const rows = [...result.confirmed.map(x => ({ student_id: x.s.student_id, ok: true })), ...result.rejected.map(x => ({ student_id: x.s.student_id, ok: false, note: x.why }))]
                  if (await onSave(rows)) setSavedName(review.name)
                }} />
            )}
          </>
        )}
      </li>
    </ol>
  )
}
