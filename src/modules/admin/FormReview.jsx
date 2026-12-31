import { useMemo, useRef, useState } from 'react'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import ConfirmButton from './ConfirmButton'
import Emails from './Emails'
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

/* Del Excel de Google a los confirmados: se apartan las respuestas raras, la señorita marca las demás en un Excel
   y con ese mismo Excel se aprueban juntas. `verdicts`: student_id → 'ok' | 'out', lo que decidió el admin. */
export default function FormReview({ period, students, match, verdicts, setVerdicts, saving, run, onApprove, onShowData, stored, upload, howTo, fileNote }) {
  const [review, setReview] = useState(null)      // { name, rows }: solo en memoria
  const fileRef = useRef(null)

  const sent = students.filter(s => match?.dataOf.has(s.student_id))
  const odd = sent.filter(s => match.odd.has(s.student_id))
  const undecided = odd.filter(s => !verdicts[s.student_id])
  const toReview = sent.filter(s => verdicts[s.student_id] !== 'out')
  const toFix = odd.filter(s => verdicts[s.student_id] !== 'ok')
  const isShown = Boolean(match) && toReview.length === stored.size && toReview.every(s => {
    const a = stored.get(s.student_id), b = match.dataOf.get(s.student_id)
    return a && ['document_number', 'address', 'phone', 'bank'].every(k => a[k] === b[k])
  })
  const undecidedNote = undecided.length > 0 && <span className="admin__muted">Antes decide qué hacer con {undecided.length === 1 ? 'la respuesta que no coincide' : `las ${undecided.length} respuestas que no coinciden`}.</span>
  const notSent = match ? students.length - sent.length : 0
  const result = useMemo(() => review && matchReview(review.rows, students, match, verdicts), [review, students, match, verdicts])
  const isOut = ({ s }) => verdicts[s.student_id] === 'out'
  const fresh = (result?.confirmed ?? []).filter(x => !x.s.approved && !isOut(x))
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
            {odd.map(s => (
              <li key={s.student_id} className="is-pending pay-review__odd">
                <strong className="pay-review__count">!</strong>
                <div>
                  <strong>{prettyPersonName(s.student_name)}</strong> <span className="admin__muted">{s.student_code}</span>
                  {match.odd.get(s.student_id).map(r => <div key={r.title} className="admin__muted"><strong>{r.title}.</strong> {r.detail}</div>)}
                  <div className="pay-review__verdict" role="group" aria-label={`Respuesta de ${prettyPersonName(s.student_name)}`}>
                    {[['ok', 'Es la misma persona'], ['out', 'Dejar fuera']].map(([value, label]) => (
                      <Button key={value} size="sm" variant={verdicts[s.student_id] === value ? 'primary' : 'ghost'} aria-pressed={verdicts[s.student_id] === value}
                        disabled={saving} onClick={() => setVerdicts(v => ({ ...v, [s.student_id]: v[s.student_id] === value ? undefined : value }))}>{label}</Button>
                    ))}
                    {match.dataOf.get(s.student_id).fileUrl && <a href={match.dataOf.get(s.student_id).fileUrl} target="_blank" rel="noopener noreferrer">Ver consentimiento ↗</a>}
                  </div>
                </div>
              </li>
            ))}
            {notSent > 0 && <Group count={notSent} title={notSent === 1 ? 'No envió el formulario' : 'No enviaron el formulario'} />}
          </ul>
        )}
        {toFix.length > 0 && (
          <details className="pay-access">
            <summary>Pedir que corrijan su respuesta ({toFix.length})</summary>
            <div className="pay-step">
              <p>En Google: 1) pon estos correos como únicos con acceso, 2) vuelve a aceptar respuestas y 3) avísales que entren al mismo enlace y editen su respuesta. Después descarga el Excel otra vez y súbelo aquí.</p>
              <Emails students={toFix} />
            </div>
          </details>
        )}
      </li>

      <li>
        <h4>Muestra a cada alumno sus datos</h4>
        <p className="admin__muted">Cada uno verá en «Ciclo de verano» sus datos de orden, sin editarlos, y se le avisará. SICHA guarda el DNI, la dirección, el celular y el banco; solo los ven él y tú.</p>
        {match ? (
          <Button size="sm" variant="ghost" disabled={saving || undecided.length > 0 || toReview.length === 0 || isShown} onClick={() => onShowData(toReview)}>
            {isShown ? `✓ Ya los ven ${plural(stored.size, 'alumno', 'alumnos')}` : `${stored.size ? 'Actualizar los datos de' : 'Mostrar sus datos a'} ${plural(toReview.length, 'alumno', 'alumnos')}`}
          </Button>
        ) : stored.size > 0 && <p><strong>✓ Ya los ven {plural(stored.size, 'alumno', 'alumnos')}.</strong></p>}
        {undecidedNote}
      </li>

      <li>
        <h4>Descarga el Excel para la señorita</h4>
        <p className="admin__muted">
          Trae solo a los que pasan tu revisión, con el enlace a su consentimiento. Se llenan las dos columnas amarillas: «Sí» o «No», y el motivo si es «No».
          Para abrir los enlaces necesita acceso a la carpeta de Drive. El DNI se compara con el del documento firmado.
        </p>
        <Button size="sm" variant="ghost" disabled={saving || !match || undecided.length > 0 || toReview.length === 0} onClick={download}>
          {match ? `Descargar Excel con ${plural(toReview.length, 'alumno', 'alumnos')}` : 'Descargar Excel para la señorita'}
        </Button>
        {undecidedNote}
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
                {result.confirmed.some(isOut) && ` No se aprueban los que dejaste fuera: ${names(result.confirmed.filter(isOut))}.`}
              </Group>
              {result.rejected.length > 0 && <Group tone="is-pending" count={result.rejected.length} title={result.rejected.length === 1 ? 'No confirmado' : 'No confirmados'}>{names(result.rejected)}.</Group>}
              {result.absent.length > 0 && (
                <Group count={result.absent.length} title={match ? (result.absent.length === 1 ? 'No envió el formulario' : 'No enviaron el formulario') : 'No están en el Excel'}>
                  {names(result.absent)}.{!match && ' No enviaron el formulario o los dejaste fuera.'}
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
