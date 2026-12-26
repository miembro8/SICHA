import { useMemo, useState, useEffect } from 'react'
import { DAYS, HOURS } from '../../shared/schedule/constants'
import { topFromTime, heightFromRange, getTodayName } from '../../shared/schedule/time'
import { useIsMobile } from '../../hooks/useMediaQuery'
import CourseBlock from './CourseBlock'
import { prettyCourseName } from '../../shared/courseName'
import './schedule-kit.css'

/* available: horas que puede el docente, [{ day_of_week, start_time, end_time }]; se pintan detrás de los bloques */
export default function WeekGrid({ sections, conflictKeys, onBlockClick, available = [] }) {
  const today = getTodayName()
  const isMobile = useIsMobile()
  const [activeDay, setActiveDay] = useState(today)

  // Si el día actual no está en DAYS (por ejemplo, domingo), usa Lunes
  useEffect(() => {
    if (!DAYS.includes(activeDay)) setActiveDay(DAYS[0])
  }, [activeDay])

  const blocks = useMemo(() => {
    const list = []
    sections.forEach(sec => {
      (sec.slots ?? []).forEach(slot => {
        list.push({
          key: `${sec.section_id}-${slot.id}`,
          sectionId: sec.section_id,
          slotId: slot.id,
          sectionCode: sec.section_code,
          groupLabel: sec.group_label,
          courseCode: sec.course_code,
          courseName: sec.course_name,
          day: slot.day_of_week,
          start: slot.start_time,
          end: slot.end_time,
          category: slot.category,
          classroom: slot.classroom_name,
          color: sec.color ?? '#334155'
        })
      })
    })
    return list
  }, [sections])

  /* ---------------- Vista móvil: tabs por día ---------------- */
  if (isMobile) {
    const dayBlocks = blocks.filter(b => b.day === activeDay)

    return (
      <div className="week-mobile">
        {/* Tabs de días */}
        <div className="week-mobile__tabs">
          {DAYS.map(d => (
            <button
              key={d}
              type="button"
              className={`week-mobile__tab ${d === activeDay ? 'is-active' : ''} ${d === today ? 'is-today' : ''}`}
              onClick={() => setActiveDay(d)}
            >
              {d.slice(0, 3)}
            </button>
          ))}
        </div>

        {/* Lista de bloques del día */}
        <div className="week-mobile__list">
          {available.some(a => a.day_of_week === activeDay) && (
            <div className="week-mobile__free">
              Disponible: {available.filter(a => a.day_of_week === activeDay).map(a => `${a.start_time}–${a.end_time}`).join(', ')}
            </div>
          )}
          {dayBlocks.length === 0 ? (
            <div className="week-mobile__empty">
              Sin clases este {activeDay.toLowerCase()}
            </div>
          ) : (
            dayBlocks
              .sort((a, b) => a.start.localeCompare(b.start))
              .map(b => {
                const hasConflict = conflictKeys?.has(b.sectionId)
                return (
                  <div
                    key={b.key}
                    className={`week-mobile__item ${hasConflict ? 'has-conflict' : ''}`}
                    style={{ borderLeftColor: b.color }}
                    onClick={e => onBlockClick?.(b, e)}
                  >
                    <div className="week-mobile__time">
                      {b.start.slice(0, 5)}<br />{b.end.slice(0, 5)}
                    </div>
                    <div className="week-mobile__info">
                      <div className="week-mobile__code">{prettyCourseName(b.courseName) || b.courseCode}</div>
                      <div className="week-mobile__meta">
                        {[b.courseCode, b.sectionCode && `Sec. ${b.sectionCode}`, b.groupLabel, b.category].filter(Boolean).join(' · ')}
                        {b.classroom && ` · ${b.classroom}`}
                      </div>
                    </div>
                    {hasConflict && <span className="week-mobile__warn">⚠</span>}
                  </div>
                )
              })
          )}
        </div>
      </div>
    )
  }

  /* ---------------- Vista desktop: grid ---------------- */
  return (
    <div className="week__scroll">
      <div className="week">
        <div className="week__corner">Hora</div>
        {DAYS.map(d => (
          <div
            key={d}
            className={`week__day-head ${d === today ? 'is-today' : ''}`}
          >
            {d}
          </div>
        ))}

        <div className="week__times">
          {HOURS.map(h => (
            <div key={h} className="week__time">
              {String(h).padStart(2, '0')}:00
            </div>
          ))}
        </div>

        {DAYS.map(d => {
          const dayBlocks = blocks.filter(b => b.day === d)
          return (
            <div key={d} className={`week__col ${d === today ? 'is-today' : ''}`}>
              {available.filter(a => a.day_of_week === d).map(a => (
                <div key={`${a.start_time}-${a.end_time}`} className="week__free" title={`Disponible ${a.start_time}–${a.end_time}`}
                  style={{ top: Math.max(topFromTime(a.start_time), 0), height: heightFromRange(a.start_time, a.end_time) }} />
              ))}
              {dayBlocks.map(b => {
                const top = topFromTime(b.start)
                const height = Math.max(heightFromRange(b.start, b.end), 22)
                const hasConflict = conflictKeys?.has(b.sectionId)
                return (
                  <CourseBlock
                    key={b.key}
                    block={b}
                    top={top}
                    height={height}
                    hasConflict={hasConflict}
                    onClick={e => onBlockClick?.(b, e)}
                  />
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}
