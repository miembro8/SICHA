import { useState } from 'react'
import Button from '../../../components/Button'
import { prettyCourseName } from '../../../shared/courseName'

const DAYS = ['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo']
const CATEGORIES = [
  { value: 'Teoria',     label: 'Teoría' },
  { value: 'Practica',   label: 'Práctica' }
]

export default function SlotEditor({ sections, classrooms, onAdd, disabled }) {
  const [sectionId, setSectionId] = useState(sections[0]?.section_id ?? '')
  const [day, setDay]             = useState('Lunes')
  const [start, setStart]         = useState('08:00')
  const [end, setEnd]             = useState('10:00')
  const [category, setCategory]   = useState('Teoria')
  const [classroomId, setClassroomId] = useState('')
  const [error, setError] = useState(null)

  function submit(e) {
    e.preventDefault()
    setError(null)

    if (!sectionId) return setError('Elige el curso')
    if (start >= end) return setError('La hora de fin debe ser mayor que la de inicio')

    onAdd({
      section_id: sectionId,
      day_of_week: day,
      start_time: start,
      end_time: end,
      category,
      classroom_id: classroomId || null
    })

    // reset parcial
    setError(null)
  }

  return (
    <form className="slot-form" onSubmit={submit}>
      <div>
        <label>{sections.some(s => s.section_code) ? 'Sección' : 'Curso'}</label>
        <select value={sectionId} onChange={e => setSectionId(e.target.value)} disabled={disabled}>
          {sections.map(s => (
            <option key={s.section_id} value={s.section_id}>
              {prettyCourseName(s.course_name) || s.course_code} ({[s.course_code, s.section_code && `Sec. ${s.section_code}`, s.group_label].filter(Boolean).join(' · ')})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label>Día</label>
        <select value={day} onChange={e => setDay(e.target.value)} disabled={disabled}>
          {DAYS.map(d => <option key={d}>{d}</option>)}
        </select>
      </div>

      <div className="slot-form__row">
        <div>
          <label>Inicio</label>
          <input type="time" value={start}
            onChange={e => setStart(e.target.value)} disabled={disabled} />
        </div>
        <div>
          <label>Fin</label>
          <input type="time" value={end}
            onChange={e => setEnd(e.target.value)} disabled={disabled} />
        </div>
      </div>

      <div>
        <label>Categoría</label>
        <select value={category} onChange={e => setCategory(e.target.value)} disabled={disabled}>
          {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </div>

      <div>
        <label>Aula</label>
        <select value={classroomId} onChange={e => setClassroomId(e.target.value)} disabled={disabled}>
          <option value="">Sin asignar</option>
          {classrooms.map(c => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.type}, cap. {c.capacity})
            </option>
          ))}
        </select>
      </div>

      {error && <div className="alert alert--error" style={{ margin: 0 }}>{error}</div>}

      <Button type="submit" variant="primary" size="sm" disabled={disabled}>
        Agregar bloque
      </Button>
    </form>
  )
}
