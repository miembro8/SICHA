import { formatTime } from '../../shared/schedule/time'
import { prettyCourseName } from '../../shared/courseName'

export default function CourseBlock({ block, top, height, hasConflict, onClick }) {
  const { courseCode, courseName, sectionCode, category, classroom, start, end, color } = block
  const name = prettyCourseName(courseName) || courseCode

  return (
    <div
      className={`block ${hasConflict ? 'has-conflict' : ''}`}
      style={{ top, height, backgroundColor: color }}
      onClick={onClick}
      title={`${name}\n${courseCode} · Sección ${sectionCode}\n${formatTime(start)}–${formatTime(end)}\n${category}${classroom ? ` · ${classroom}` : ''}`}
    >
      <div className={`block__name ${height > 70 ? 'is-2l' : ''}`}>{name}</div>
      <div className="block__meta">
        {courseCode} · {sectionCode} · {category}
      </div>
      {height > 70 && (
        <div className="block__time">
          {formatTime(start)}–{formatTime(end)}
        </div>
      )}
    </div>
  )
}
