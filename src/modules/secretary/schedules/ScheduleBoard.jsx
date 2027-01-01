import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getScheduleBoard, getSchedulePeriod } from '../../../services/secretary.service'
import Card from '../../../components/Card'
import Button from '../../../components/Button'
import Spinner from '../../../components/Spinner'
import EmptyState from '../../../components/EmptyState'
import CourseTitle from '../../../components/CourseTitle'
import { prettyPersonName } from '../../../shared/personName'
import ScheduleMap from './ScheduleMap'
import '../secretary.css'
import '../../admin/admin.css'

const STAGE = {
  empty:     { label: 'Sin horario',             tone: 'is-todo' },
  returned:  { label: 'Devuelto para corregir',  tone: 'is-todo' },
  left_out:  { label: 'Falta en el horario enviado', tone: 'is-todo' },
  reference: { label: 'Horario del ciclo anterior' },
  draft:     { label: 'Borrador' },
  shared:    { label: 'Compartido con alumnos',  tone: 'is-final' },
  final:     { label: 'Horario final enviado',   tone: 'is-final' }
}

/* Qué le toca hacer a la secretaría en cada etapa */
const TODO = {
  configuracion:        'Los cursos aparecen aquí cuando el administrador los abre.',
  sondeo_abierto:       'El sondeo 1 sigue abierto. Los cursos aparecen aquí cuando el administrador los abre.',
  cursos_en_evaluacion: 'Arma el horario de cada curso y compártelo con los alumnos.',
  confirmacion_final:   'Los alumnos están en el sondeo 2 y deciden con estos horarios. Lo que compartes es el horario definitivo: solo cambia si el administrador te lo devuelve antes de que cierre el sondeo 2.',
  sondeo_2_cerrado:     'El sondeo 2 ya cerró y los horarios compartidos quedaron fijos. Si falta alguno, completa solo ese: sin él los alumnos no pueden pasar al siguiente paso.',
  cursos_confirmados:   'Los horarios ya son definitivos. Si se abre otro curso, completa solo ese.',
  confirmacion_pago:    'Los alumnos están confirmando sus cursos. Los horarios ya son definitivos.',
  horario_publicado:    'El horario guía ya se publicó y es definitivo.',
  cerrado:              'El ciclo ya cerró.'
}
const SUMMER_FINAL = 'Horario definitivo'
const REGULAR_TODO = 'Cada curso empieza con el horario del ciclo anterior. Cámbialo según lo que te diga el docente y envíalo como final.'

const plain = s => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/* Cursos abiertos del periodo activo: docente, horario y qué falta */
export default function ScheduleBoard() {
  const [period, setPeriod] = useState(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)
  const [q, setQ] = useState('')
  const [stage, setStage] = useState('')

  useEffect(() => {
    (async () => {
      try {
        const p = await getSchedulePeriod()
        setPeriod(p)
        if (p) setRows(await getScheduleBoard(p))
      } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
  }, [])

  const shown = useMemo(() => rows.filter(r =>
    (!stage || r.stage === stage)
    && plain(q).split(/\s+/).every(w => plain(`${r.course_name} ${r.course_code} ${r.teacher_name}`).includes(w))
  ), [rows, q, stage])

  if (busy) return <Spinner label="Cargando cursos…" />
  if (error) return <div className="alert alert--error">{error}</div>
  if (!period) return <EmptyState icon="📅" title="No hay periodo activo" description="Cuando el administrador active un periodo, aquí verás sus cursos." />

  const isSummer = period.type === 'verano'
  const count = s => rows.filter(r => r.stage === s).length
  // Verano: lo compartido ya es el horario definitivo, no hay un segundo envío
  const done = count('final') + (isSummer ? count('shared') : 0)
  const label = s => (isSummer && s === 'final' ? SUMMER_FINAL : STAGE[s].label)

  return (
    <div className="board">
    <Card title={`Horarios · ${period.name}`}>
      <p className="u-muted" style={{ marginTop: 0 }}>{isSummer ? TODO[period.state] : REGULAR_TODO}</p>
      {rows.length === 0 ? (
        <EmptyState icon="🗓️" title="Todavía no hay cursos abiertos"
          description={isSummer ? 'Te avisaremos cuando el administrador abra uno.' : 'Aparecen cuando el administrador pasa el periodo a «Horarios en elaboración».'} />
      ) : (
        <>
          <strong>{done} de {rows.length} {isSummer ? 'con horario compartido' : 'con horario final'}</strong>
          <div className="board__filters">
            <input className="form-input" type="search" aria-label="Buscar" placeholder="Buscar curso o docente" value={q} onChange={e => setQ(e.target.value)} />
            <select className="form-select" aria-label="Estado" value={stage} onChange={e => setStage(e.target.value)}>
              <option value="">Todos los estados</option>
              {Object.keys(STAGE).filter(count).map(s => <option key={s} value={s}>{label(s)} ({count(s)})</option>)}
            </select>
          </div>
          <div className="admin__table">
            <table className="tbl">
              <thead><tr><th>Curso</th><th>Docente</th><th>Horario</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.section_id}>
                    <td><CourseTitle name={r.course_name} code={r.course_code} section={r.section_code} extra={r.group_label} /></td>
                    <td data-label="Docente">{r.teacher_name ? prettyPersonName(r.teacher_name) : 'Sin docente'}</td>
                    <td data-label="Horario">{r.schedule_text || '—'}</td>
                    <td data-label="Estado">
                      <span className={`board__status ${STAGE[r.stage].tone ?? ''}`}>{label(r.stage)}</span>
                      {r.stage === 'left_out' && <div className="admin__muted">Pide al administrador que devuelva el horario de este docente para agregarlo.</div>}
                    </td>
                    <td>
                      {r.teacher_name && (
                        <Link to={`/secretaria/horarios/${encodeURIComponent(r.teacher_name)}`}>
                          <Button size="sm" variant={['empty', 'returned'].includes(r.stage) ? 'primary' : 'ghost'}>
                            {r.stage === 'empty' ? 'Armar horario'
                              : isSummer && r.stage === 'returned' ? 'Corregir'
                              : ['final', 'left_out'].includes(r.stage) || (r.stage === 'shared' && period.state !== 'cursos_en_evaluacion') ? 'Ver' : 'Editar'}
                          </Button>
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {shown.length === 0 && <p className="u-muted">Ningún curso coincide con la búsqueda.</p>}
        </>
      )}
    </Card>
    {isSummer && rows.length > 0 && <ScheduleMap period={period} rows={rows} />}
    </div>
  )
}
