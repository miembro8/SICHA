import { useEffect, useState } from 'react'
import Button from '../../../components/Button'
import { prettyCourseName } from '../../../shared/courseName'
import { DAYS as WEEK_DAYS, HOUR_START, HOUR_END } from '../../../shared/schedule/constants'

const DAYS = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
const CATEGORIES = [
  { value: 'Teoria',     label: 'Teoría' },
  { value: 'Practica',   label: 'Práctica' }
]

/* onCheck (opcional): revisa el bloque antes de agregarlo y devuelve { blocks: [], warnings: [] }.
   weekOnly (verano): solo días y horas que se ven en «Vista semanal» */
export default function SlotEditor({ sections, classrooms, onAdd, onCheck, weekOnly = false, disabled }) {
  const [sectionId, setSectionId] = useState(sections[0]?.section_id ?? '')
  const [day, setDay]             = useState('Lunes')
  const [start, setStart]         = useState('08:00')
  const [end, setEnd]             = useState('10:00')
  const [category, setCategory]   = useState('Teoria')
  const [classroomId, setClassroomId] = useState('')
  const [error, setError] = useState(null)
  const [checking, setChecking] = useState(false)
  const [review, setReview] = useState(null)   // { slot, blocks, warnings }

  // Si cambia algo del bloque, lo revisado ya no vale
  useEffect(() => { setReview(null) }, [sectionId, day, start, end, category, classroomId])

  async function submit(e) {
    e.preventDefault()
    setError(null); setReview(null)

    if (!sectionId) return setError('Elige el curso')
    if (start >= end) return setError('La hora de fin debe ser mayor que la de inicio')

    const slot = {
      section_id: sectionId,
      day_of_week: day,
      start_time: start,
      end_time: end,
      category,
      classroom_id: classroomId || null
    }
    // En verano el bloque solo se ve en «Vista semanal»: no puede quedar fuera de sus horas
    if (weekOnly && (Number(start.slice(0, 2)) < HOUR_START || end > `${HOUR_END}:00`)) {
      return setError(`La clase debe estar entre las ${String(HOUR_START).padStart(2, '0')}:00 y las ${HOUR_END}:00`)
    }

    setChecking(true)
    try {
      const { blocks, warnings } = onCheck ? await onCheck(slot) : { blocks: [], warnings: [] }
      if (blocks.length || warnings.length) setReview({ slot, blocks, warnings })
      else onAdd(slot)
    } catch (err) { setError(`No se pudo revisar el bloque, así que no se agregó. ${err.message}`) }
    finally { setChecking(false) }
  }

  const locked = disabled || checking

  return (
    <form className="slot-form" onSubmit={submit}>
      <div>
        <label>{sections.some(s => s.section_code) ? 'Sección' : 'Curso'}</label>
        <select value={sectionId} onChange={e => setSectionId(e.target.value)} disabled={locked}>
          {sections.map(s => (
            <option key={s.section_id} value={s.section_id}>
              {prettyCourseName(s.course_name) || s.course_code} ({[s.course_code, s.section_code && `Sec. ${s.section_code}`, s.group_label].filter(Boolean).join(' · ')})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label>Día</label>
        <select value={day} onChange={e => setDay(e.target.value)} disabled={locked}>
          {(weekOnly ? WEEK_DAYS : DAYS).map(d => <option key={d}>{d}</option>)}
        </select>
      </div>

      <div className="slot-form__row">
        <div>
          <label>Inicio</label>
          <input type="time" value={start}
            onChange={e => setStart(e.target.value)} disabled={locked} />
        </div>
        <div>
          <label>Fin</label>
          <input type="time" value={end}
            onChange={e => setEnd(e.target.value)} disabled={locked} />
        </div>
      </div>

      <div>
        <label>Categoría</label>
        <select value={category} onChange={e => setCategory(e.target.value)} disabled={locked}>
          {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>

      <div>
        <label>Aula</label>
        <select value={classroomId} onChange={e => setClassroomId(e.target.value)} disabled={locked}>
          <option value="">Sin asignar</option>
          {classrooms.map(c => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.type}, cap. {c.capacity})
            </option>
          ))}
        </select>
      </div>

      {error && <div className="alert alert--error" style={{ margin: 0 }}>{error}</div>}

      <Button type="submit" variant="primary" size="sm" disabled={locked}>
        {checking ? 'Revisando…' : 'Agregar bloque'}
      </Button>

      {review && (
        <div className={`alert ${review.blocks.length ? 'alert--error' : 'alert--warning'}`} style={{ margin: 0 }} role="alert">
          <strong>
            {review.blocks.length ? 'No se agregó' : 'Antes de agregarlo'}: {review.slot.day_of_week} {review.slot.start_time}–{review.slot.end_time}
          </strong>
          <ul className="slot-form__review">
            {[...review.blocks, ...review.warnings].map((m, i) => <li key={i}>{m}</li>)}
          </ul>
          {review.blocks.length === 0 && (
            <div className="slot-form__choice">
              <Button size="sm" variant="primary" disabled={locked}
                onClick={() => { onAdd(review.slot); setReview(null) }}>
                Agregar de todos modos
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setReview(null)}>Cancelar</Button>
            </div>
          )}
        </div>
      )}
    </form>
  )
}
