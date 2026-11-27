import { useMemo, useState } from 'react'

export default function CoursePickerSidebar({ courses, pickedIds, onToggle }) {
  const [search, setSearch] = useState('')
  const [cycleFilter, setCycleFilter] = useState(new Set())
  const [onlyElectives, setOnlyElectives] = useState(false)

  // Agrupar por curso (la vista devuelve una fila por sección)
  const grouped = useMemo(() => {
    const map = new Map()
    courses.forEach(c => {
      if (!map.has(c.course_id)) {
        map.set(c.course_id, {
          course_id:     c.course_id,
          course_code:   c.course_code,
          course_name:   c.course_name,
          cycle_in_plan: c.cycle_in_plan,
          course_type:   c.course_type,
          credits:       c.credits,
          sections: []
        })
      }
      map.get(c.course_id).sections.push(c)
    })
    return [...map.values()].sort((a, b) => {
      const rank = (x) =>
        x.course_type === 'obligatorio' ? 0 :
        x.course_type === 'electivo'    ? 1 : 2
      const ra = rank(a), rb = rank(b)
      if (ra !== rb) return ra - rb
      if (a.cycle_in_plan != null && b.cycle_in_plan != null) {
        return a.cycle_in_plan - b.cycle_in_plan
      }
      return a.course_code.localeCompare(b.course_code)
    })
  }, [courses])

  const cycles = useMemo(
    () => [...new Set(grouped.filter(g => g.cycle_in_plan != null).map(g => g.cycle_in_plan))]
      .sort((a, b) => a - b),
    [grouped]
  )

  const filtered = useMemo(() => grouped.filter(g => {
    if (search) {
      const q = search.toLowerCase()
      if (!`${g.course_code} ${g.course_name}`.toLowerCase().includes(q)) return false
    }
    if (cycleFilter.size > 0 && !cycleFilter.has(g.cycle_in_plan)) return false
    if (onlyElectives && g.course_type === 'obligatorio') return false
    return true
  }), [grouped, search, cycleFilter, onlyElectives])

  function toggleCycle(cycle) {
    setCycleFilter(prev => {
      const next = new Set(prev)
      next.has(cycle) ? next.delete(cycle) : next.add(cycle)
      return next
    })
  }

  function clearFilters() {
    setSearch('')
    setCycleFilter(new Set())
    setOnlyElectives(false)
  }

  return (
    <div>
      <div className="picker__filters">
        <input
          type="text"
          className="form-input"
          placeholder="Buscar curso o código…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <div className="picker__cycles">
          {cycles.map(c => (
            <button
              key={c}
              type="button"
              className={`picker__cycle-chip ${cycleFilter.has(c) ? 'is-active' : ''}`}
              onClick={() => toggleCycle(c)}
            >
              {c}
            </button>
          ))}
          <button
            type="button"
            className={`picker__cycle-chip ${onlyElectives ? 'is-active' : ''}`}
            onClick={() => setOnlyElectives(v => !v)}
          >
            Electivos
          </button>
        </div>

        <button type="button" className="picker__clear" onClick={clearFilters}>
          Limpiar filtros
        </button>
      </div>

      <div className="picker__list">
        {filtered.map(g => (
          <div key={g.course_id} className="picker__group">
            <div className="picker__course">
              <div className="picker__course-title">
                {g.course_code} — {g.course_name}
                {g.course_type === 'electivo' && (
                  <span className="course-tag is-elective">Electivo</span>
                )}
                {g.course_type === 'electivo_complementario' && (
                  <span className="course-tag is-complementary">Electivo comp.</span>
                )}
              </div>
              <div className="picker__course-code">
                {g.cycle_in_plan != null ? `Ciclo ${g.cycle_in_plan}` : 'Sin ciclo'}
                {' · '}{g.credits} créditos · {g.sections.length} secc.
              </div>
            </div>

            <div className="picker__sections">
              {g.sections.map(s => {
                const picked = pickedIds.has(s.section_id)
                return (
                  <label key={s.section_id} className="picker__section">
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() => onToggle(s.section_id)}
                    />
                    <div>
                      <div>
                        <strong>Sección {s.section_code}</strong>
                        {s.teacher_name && <> · {s.teacher_name}</>}
                      </div>
                      <div className="picker__section-info">
                        Cap. {s.section_capacity}
                        {s.is_published && ' · publicada'}
                      </div>
                    </div>
                  </label>
                )
              })}
            </div>
          </div>
        ))}
        {filtered.length === 0 && (
          <div className="u-muted" style={{ padding: 20, textAlign: 'center' }}>
            Sin cursos que coincidan con los filtros
          </div>
        )}
      </div>
    </div>
  )
}
