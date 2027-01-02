import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import ConfirmButton from './ConfirmButton'
import { CopyButton, nameList } from './Emails'
import Group from './ReviewGroup'
import OrderCorrections from './OrderCorrections'
import OrderDataForm from './OrderDataForm'
import { matchReview, readReview, reviewWorkbook } from './reviewExcel'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const names = list => list.map(({ s, why }) => prettyPersonName(s.student_name) + (why ? `: ${why}` : '')).join('. ').replace(/\.$/, '')

/* Los que no envían: se copian para avisarles */
function NotSent({ students }) {
  if (!students.length) return null
  return (
    <Group count={students.length} title={students.length === 1 ? 'No envió' : 'No enviaron'}>
      {names(students.map(s => ({ s })))}. Salen cuando cierres, salvo que sigan por carta.
      <div style={{ marginTop: 8 }}><CopyButton text={nameList(students)} label="Copiar lista para WhatsApp" /></div>
    </Group>
  )
}

/* De las respuestas de Google a los confirmados. Las respuestas se guardan una sola vez; desde ahí los datos salen de SICHA,
   se corrigen alumno por alumno y van en el Excel que marca la señorita. Los observados se revisan aparte, sin tocar al resto. */
export default function FormReview({ period, students, match, stored, saving, run, onSaveData, onReload, onSave, upload, howTo, fileNote }) {
  const [review, setReview] = useState(null)      // { name, rows }: solo en memoria
  const [savedName, setSavedName] = useState(null)
  const [editing, setEditing] = useState(null)    // student_id del observado con su enlace a la vista
  const fileRef = useRef(null)

  const isStored = stored.size > 0
  const result = useMemo(() => review && matchReview(review.rows, students, stored), [review, students, stored])

  if (!isStored) {
    const sent = match ? students.filter(s => match.dataOf.has(s.student_id)) : []
    const notSent = match ? students.filter(s => !match.dataOf.has(s.student_id)) : []
    const odd = sent.filter(s => match.odd.has(s.student_id))
    return (
      <ol className="pay-review">
        <li>
          <h4>Sube las respuestas de Google, una sola vez</h4>
          <p className="admin__muted">SICHA las une con el nombre y el código de cada alumno, por su correo UNI. {howTo}</p>
          {upload}
          {fileNote}
          {match && (
            <>
              <ul className="pay-review__groups">
                <Group tone="is-ok" count={sent.length} title={sent.length === 1 ? 'Envió el formulario' : 'Enviaron el formulario'}>
                  {odd.length > 0 && <>Después podrás corregir: {odd.map(s => `${prettyPersonName(s.student_name)}, ${match.odd.get(s.student_id)}`).join('. ')}.</>}
                </Group>
                <NotSent students={notSent} />
              </ul>
              {sent.length > 0 && (
                <ConfirmButton disabled={saving} label={`Guardar y mostrar a ${plural(sent.length, 'alumno', 'alumnos')}`} yes="Sí, guardar" onConfirm={() => onSaveData(sent)}
                  ask="Se guardan su DNI, dirección, celular, banco y el enlace de su consentimiento, y se les avisa para que los revisen. Ya no podrás subir otro Excel de Google: lo que esté mal se corrige alumno por alumno." />
              )}
            </>
          )}
        </li>
      </ol>
    )
  }

  const sent = students.filter(s => stored.has(s.student_id))
  const notSent = students.filter(s => !stored.has(s.student_id))
  const observed = sent.filter(s => !s.approved && stored.get(s.student_id).note)
  const download = (list, suffix = '') => run(async () => {
    const { default: writeExcelFile } = await import('write-excel-file/browser')
    await writeExcelFile(...reviewWorkbook(list, stored)).toFile(`revision-${period.code}${suffix}.xlsx`.replace(/\s+/g, '-'))
  })
  function pickFile(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) run(async () => { const rows = await readReview(file); setReview({ name: file.name, rows }); setSavedName(null) })
  }
  const inFile = result ? result.confirmed.length + result.rejected.length : 0

  return (
    <ol className="pay-review">
      <li>
        <h4>✓ Respuestas guardadas</h4>
        <ul className="pay-review__groups">
          <Group tone="is-ok" count={sent.length} title={sent.length === 1 ? 'Envió el formulario y ya ve sus datos' : 'Enviaron el formulario y ya ven sus datos'} />
          <NotSent students={notSent} />
        </ul>
      </li>

      <li>
        <h4>Corrige lo que te avisen</h4>
        <p className="admin__muted">El alumno te escribe con su código y el dato correcto. Al guardar lo ve al momento y le llega un aviso. Los nombres se corrigen en <Link to="/admin/usuarios">Usuarios y roles</Link>.</p>
        <details className="pay-access">
          <summary>Ver y corregir los datos de {plural(sent.length, 'alumno', 'alumnos')}</summary>
          <OrderCorrections periodId={period.id} students={students} stored={stored} onSaved={onReload} />
        </details>
      </li>

      <li>
        <h4>Envía el Excel a la señorita</h4>
        <p className="admin__muted">Descárgalo cuando termines de corregir. Ella marca «Sí» o «No» en «¿Todo bien?» y escribe el motivo en «Observación». Necesita acceso a la carpeta de Drive para abrir los documentos.</p>
        <Button size="sm" variant={sent.some(s => s.approved) || observed.length ? 'ghost' : 'primary'} disabled={saving || !sent.length} onClick={() => download(sent)}>Descargar Excel con {plural(sent.length, 'alumno', 'alumnos')}</Button>
      </li>

      <li>
        <h4>Sube el Excel revisado</h4>
        <p className="admin__muted">Sirve para el Excel con todos y para el de los observados: quien no viene en el archivo queda como estaba.</p>
        <input ref={fileRef} type="file" accept=".xlsx" hidden aria-label="Excel revisado" onChange={pickFile} />
        <Button size="sm" variant={review ? 'ghost' : 'primary'} disabled={saving} onClick={() => fileRef.current.click()}>{review ? 'Subir otro Excel revisado' : 'Subir Excel revisado'}</Button>
        {result && (savedName === review.name ? <p><strong>✓ Revisión guardada.</strong></p> : (
          <>
            <p className="admin__muted">{review.name}: {plural(review.rows.length, 'alumno', 'alumnos')}.</p>
            <ul className="pay-review__groups">
              <Group tone="is-ok" count={result.confirmed.length} title={result.confirmed.length === 1 ? 'Confirmado' : 'Confirmados'} />
              {result.rejected.length > 0 && <Group tone="is-pending" count={result.rejected.length} title={result.rejected.length === 1 ? 'Observado' : 'Observados'}>{names(result.rejected)}.</Group>}
              {result.kept.length > 0 && <Group count={result.kept.length} title={result.kept.length === 1 ? 'No viene en este Excel: queda como estaba' : 'No vienen en este Excel: quedan como estaban'} />}
            </ul>
            {result.unknown.length > 0 && (
              <div className="alert alert--warning">
                <span><strong>{result.unknown.length === 1 ? '1 código del Excel no es de nadie con datos guardados' : `${result.unknown.length} códigos del Excel no son de nadie con datos guardados`}:</strong> {result.unknown.join(', ')}. Revisa si {result.unknown.length === 1 ? 'está mal escrito' : 'están mal escritos'}.</span>
              </div>
            )}
            {inFile > 0 && (
              <ConfirmButton disabled={saving} yes="Sí, guardar"
                label="Guardar la revisión"
                ask={`${plural(result.confirmed.length, 'confirmado', 'confirmados')}${result.confirmed.length ? ', que recibirán un aviso,' : ''} y ${plural(result.rejected.length, 'observado', 'observados')}. Nadie sale todavía: los observados salen si cierras sin que estén confirmados.`}
                onConfirm={async () => {
                  const rows = [...result.confirmed.map(x => ({ student_id: x.s.student_id, ok: true })), ...result.rejected.map(x => ({ student_id: x.s.student_id, ok: false, note: x.why }))]
                  if (await onSave(rows)) setSavedName(review.name)
                }} />
            )}
          </>
        ))}
      </li>

      {observed.length > 0 && (
        <li>
          <h4>{observed.length === 1 ? 'Falta 1 observado' : `Faltan ${observed.length} observados`}</h4>
          <p className="admin__muted">Avísales y pídeles el documento corregido por correo, con su código como nombre. Súbelo a Drive y cambia aquí su enlace. Si lo que está mal es un dato, como el DNI, corrígelo en el punto 2. Después descarga el Excel solo con ellos, envíaselo a la señorita y súbelo arriba.</p>
          <ul className="order-observed">
            {observed.map(s => {
              const d = stored.get(s.student_id)
              return (
                <li key={s.student_id}>
                  <div>
                    <strong>{prettyPersonName(s.student_name)}</strong> <span className="admin__muted">{s.student_code}</span>
                    <div>{d.note}</div>
                  </div>
                  <div className="order-observed__actions">
                    {d.consent_fixed_at ? <span className="pay-mark__state is-ok">Enlace nuevo</span> : d.corrected_at && <span className="pay-mark__state is-ok">Dato corregido</span>}
                    {d.fileUrl && <a href={d.fileUrl} target="_blank" rel="noopener noreferrer">Abrir PDF ↗</a>}
                    <Button size="sm" variant="ghost" aria-expanded={editing === s.student_id} onClick={() => setEditing(editing === s.student_id ? null : s.student_id)} aria-label={`Cambiar enlace del PDF de ${prettyPersonName(s.student_name)}`}>Cambiar enlace del PDF</Button>
                  </div>
                  {editing === s.student_id && (
                    <OrderDataForm periodId={period.id} studentId={s.student_id} data={d} onlyLink onCancel={() => setEditing(null)}
                      onSaved={async () => { await onReload(); setEditing(null) }} />
                  )}
                </li>
              )
            })}
          </ul>
          <div className="pay-copies">
            <Button size="sm" disabled={saving} onClick={() => download(observed, '-observados')}>Descargar Excel {observed.length === 1 ? 'del observado' : `de los ${observed.length} observados`}</Button>
            <CopyButton text={observed.map(s => `${nameList([s])}: ${stored.get(s.student_id).note}`).join('\n')} label="Copiar lista para avisarles" />
          </div>
        </li>
      )}
    </ol>
  )
}
