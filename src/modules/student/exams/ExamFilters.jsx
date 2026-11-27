export default function ExamFilters({
  periods, types, courses,
  period, type, course,
  onChange, onClear, disabled
}) {
  return (
    <div className="exams__filters">
      <div className="exams__filter">
        <label>Periodo</label>
        <select value={period} onChange={e => onChange('period', e.target.value)} disabled={disabled}>
          <option value="">Todos los periodos</option>
          {periods.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>

      <div className="exams__filter">
        <label>Tipo de evaluación</label>
        <select value={type} onChange={e => onChange('type', e.target.value)} disabled={disabled}>
          <option value="">Todas</option>
          {types.map(t => <option key={t.code} value={t.code}>{t.label}</option>)}
        </select>
      </div>

      <div className="exams__filter">
        <label>Curso</label>
        <select value={course} onChange={e => onChange('course', e.target.value)} disabled={disabled}>
          <option value="">Todos los cursos</option>
          {courses.map(c => (
            <option key={c.id} value={c.id}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>
      </div>

      <button
        onClick={onClear}
        disabled={disabled || (!period && !type && !course)}
        className="btn btn--ghost btn--sm"
        style={{ height: 38 }}
      >
        Limpiar filtros
      </button>
    </div>
  )
}
