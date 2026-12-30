const ELECTIVES = { electivo: 'Electivo', electivo_complementario: 'Electivo complementario' }

export const electiveLabel = c => ELECTIVES[c.course_type]

export const matchesCycle = (c, filter) =>
  !filter || (ELECTIVES[filter] ? c.course_type === filter : String(c.cycle_in_plan) === String(filter))

/* Filtro de los sondeos 1 y 2. Los electivos llegan en la lista desde el 6.º ciclo relativo, o desde 5.º si se permite adelantar. */
export default function CycleFilter({ courses, value, onChange, disabled }) {
  const cycles = [...new Set(courses.map(c => c.cycle_in_plan))].filter(x => x != null).sort((a, b) => a - b)
  const types = Object.keys(ELECTIVES).filter(t => courses.some(c => c.course_type === t))
  return (
    <div className="form-row">
      <label className="form-label" htmlFor="cycle-filter">Filtrar por ciclo</label>
      <select id="cycle-filter" className="form-select" value={value} disabled={disabled} onChange={e => onChange(e.target.value)}>
        <option value="">Todos los ciclos</option>
        {cycles.map(c => <option key={c} value={c}>Ciclo {c}</option>)}
        {types.map(t => <option key={t} value={t}>{ELECTIVES[t]}</option>)}
      </select>
    </div>
  )
}
