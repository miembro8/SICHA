import { useState } from 'react'
import { prettyCourseName } from '../../../shared/courseName'

export default function SectionPicker({ sections, pickedIds, onToggle, disabled }) {
  const [openCourses, setOpenCourses] = useState(() => new Set())

  // Agrupar por curso
  const byCourse = new Map()
  sections.forEach(s => {
    if (!byCourse.has(s.course_id)) {
      byCourse.set(s.course_id, {
        course_id: s.course_id,
        course_code: s.course_code,
        course_name: s.course_name,
        cycle: s.cycle,
        sections: []
      })
    }
    byCourse.get(s.course_id).sections.push(s)
  })

  function toggleCourse(id) {
    setOpenCourses(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  return (
    <div>
      {[...byCourse.values()].map(course => {
        const isOpen = openCourses.has(course.course_id)
        return (
          <div className="picker__group" key={course.course_id}>
            <div className="picker__course" onClick={() => toggleCourse(course.course_id)}>
              <div>
                <div className="picker__course-title">
                  {prettyCourseName(course.course_name)}
                </div>
                <div className="picker__course-code">
                  {course.course_code} · {course.cycle ? `Ciclo ${course.cycle}` : 'Electivo'} · {course.sections.length} sección(es)
                </div>
              </div>
              <span className="picker__chevron">{isOpen ? '▾' : '▸'}</span>
            </div>

            {isOpen && (
              <div className="picker__sections">
                {course.sections.map(sec => {
                  const picked = pickedIds.has(sec.section_id)
                  return (
                    <label
                      key={sec.section_id}
                      className={`picker__section ${disabled ? 'is-locked' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={picked}
                        disabled={disabled}
                        onChange={() => onToggle(sec.section_id)}
                      />
                      <div>
                        <div><strong>Sección {sec.section_code}</strong></div>
                        <div className="picker__section-info">
                          {sec.slots.length} bloque(s) · cap. {sec.capacity}
                        </div>
                      </div>
                    </label>
                  )
                })}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
