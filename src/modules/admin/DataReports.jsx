import { useEffect, useState } from 'react'
import { getDataReports, getSchools, resolveDataReport } from '../../services/myData.service'
import Card from '../../components/Card'
import Button from '../../components/Button'
import { prettyPersonName } from '../../shared/personName'
import { schoolName } from '../../shared/schoolName'
import ConfirmButton from './ConfirmButton'

const FIELDS = [['first_names', 'Nombres'], ['paternal_surname', 'Paterno'], ['maternal_surname', 'Materno']]

/* Avisos de los alumnos sobre su nombre o su escuela: qué dice SICHA y qué debería decir */
export default function DataReports({ onChange }) {
  const [reports, setReports] = useState([])
  const [schools, setSchools] = useState([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const load = () => Promise.all([getDataReports(), getSchools()]).then(([r, s]) => { setReports(r); setSchools(s) })
  useEffect(() => { load().catch(e => setError(e.message)) }, [])
  if (!reports.length) return error ? <div className="alert alert--error" role="alert">{error}</div> : null

  const schoolOf = id => schoolName(schools.find(s => s.id === id)?.name) || 'Sin escuela'
  async function resolve(id, accept) {
    setSaving(true); setError(null)
    try { await resolveDataReport(id, accept); await load(); onChange?.() } catch (e) { setError(e.message) } finally { setSaving(false) }
  }

  return (
    <Card title={`Datos por corregir (${reports.length})`}>
      <p className="admin__muted" style={{ marginTop: 0 }}>Avisos de los alumnos en «Mis datos». Compáralos con una fuente oficial antes de corregir.</p>
      {error && <div className="alert alert--error" role="alert">{error}</div>}
      <ul className="data-reports">
        {reports.map(r => {
          const rows = [...FIELDS.map(([key, label]) => [label, prettyPersonName(r.names[key]) || '—', prettyPersonName(r.report[key]) || '—']),
            ['Escuela', schoolOf(r.school_id), schoolOf(r.report.school_id)]].filter(([, now, asked]) => now !== asked)
          const changesSchool = r.report.school_id !== r.school_id
          const isSame = !rows.length && !r.report.note     // lo que pide ya es lo que SICHA tiene
          return (
            <li key={r.student_id}>
              <div><strong>{prettyPersonName(r.full_name)}</strong> <span className="admin__muted">{r.code} · {r.email}</span></div>
              {rows.map(([label, now, asked]) => <div key={label}><span className="admin__muted">{label}:</span> <s>{now}</s> → <strong>{asked}</strong></div>)}
              {isSame && <>
                {FIELDS.map(([key, label]) => <div key={key}><span className="admin__muted">{label}:</span> <strong>{prettyPersonName(r.report[key]) || '—'}</strong></div>)}
                <div>Lo que indicó es igual a lo que SICHA ya tiene: no hay nada que corregir.</div>
              </>}
              {r.report.note && <div>«{r.report.note}»</div>}
              <div className="stage-confirm__actions">
                {rows.length > 0 && <ConfirmButton label="Corregir" yes="Sí, corregir" disabled={saving}
                  ask={`Se cambia en SICHA y se le avisa al alumno.${changesSchool ? ' Al cambiar de escuela, sus votos pasan al grupo de la nueva escuela y verá otros cursos.' : ''}`}
                  onConfirm={() => resolve(r.student_id, true)} />}
                {isSame
                  ? <Button disabled={saving} onClick={() => resolve(r.student_id, true)}>Datos correctos</Button>
                  : <Button variant="ghost" disabled={saving} onClick={() => resolve(r.student_id, false)}>Dejar como está</Button>}
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
