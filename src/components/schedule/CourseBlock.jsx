import { formatTime } from '../../shared/schedule/time'
import { prettyCourseName } from '../../shared/courseName'

export default function CourseBlock({ block, top, height, hasConflict, onClick }) {
  const { courseCode, courseName, sectionCode, groupLabel, category, classroom, start, end, color } = block
  const name = prettyCourseName(courseName) || courseCode

  return (
    <div
      className={`block ${hasConflict ? 'has-conflict' : ''}`}
      style={{ top, height, backgroundColor: color }}
      onClick={onClick}
      title={`${name}\n${[courseCode, sectionCode && `Sección ${sectionCode}`, groupLabel].filter(Boolean).join(' · ')}\n${formatTime(start)}–${formatTime(end)}\n${category}${classroom ? ` · ${classroom}` : ''}`}
    >
      <div className={`block__name ${height > 70 ? 'is-2l' : ''}`}>{name}</div>
      <div className="block__meta">
        {[courseCode, sectionCode, groupLabel, category].filter(Boolean).join(' · ')}
      </div>
      {height > 70 && (
        <div className="block__time">
          {formatTime(start)}–{formatTime(end)}
        </div>
      )}
    </div>
  )
}
