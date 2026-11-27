import { formatTime } from '../../shared/schedule/time'

export default function CourseBlock({ block, top, height, hasConflict, onClick }) {
  const { courseCode, sectionCode, category, classroom, start, end, color } = block

  return (
    <div
      className={`block ${hasConflict ? 'has-conflict' : ''}`}
      style={{ top, height, backgroundColor: color }}
      onClick={onClick}
      title={`${courseCode} · ${sectionCode}\n${formatTime(start)}–${formatTime(end)}\n${category}${classroom ? ` · ${classroom}` : ''}`}
    >
      <div className="block__name">{courseCode}</div>
      <div className="block__meta">
        {sectionCode} · {category}
      </div>
      {height > 55 && (
        <div className="block__time">
          {formatTime(start)}–{formatTime(end)}
        </div>
      )}
    </div>
  )
}
