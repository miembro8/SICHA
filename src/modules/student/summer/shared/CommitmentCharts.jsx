import { prettyCourseName } from '../../../../shared/courseName'
import CourseName from '../../../../components/CourseName'
import LetterTag from '../../../../components/LetterTag'
import './commitment-charts.css'

const nameOf = r => prettyCourseName(r.course_name) || r.course_code

/* Sondeo 1: tres gráficas con la misma escala; el total es el que se compara con el mínimo.
   `single`: desde el sondeo 2 solo se decide si se lleva o no, y basta una. */
export default function CommitmentCharts({ rows, single = false }) {
  if (rows.length === 0) return null
  const max = Math.max(1, ...rows.map(r => Math.max(r.interested, r.min_interested))) * 1.1
  const unmarked = single ? 0 : rows.reduce((n, r) => n + r.interested - r.sure - r.optional, 0)
  const charts = single ? [
    { key: 'interested', title: 'Alumnos por curso', hint: 'Los que llevan cada curso. La línea marca el mínimo.' }
  ] : [
    { key: 'interested', title: 'Total', hint: 'Sí o sí y opcionales. Es el número que cuenta para el mínimo.' },
    { key: 'sure',       title: 'Sí o sí', hint: 'Alumnos que lo llevarán sí o sí.' },
    { key: 'optional',   title: 'Opcional', hint: 'Alumnos que lo tienen como opcional.' }
  ]
  return (
    <section aria-label="Alumnos por curso">
      <div className="commit-charts">
        {charts.map(c => (
          <div key={c.key} className="commit-chart">
            <h3>{c.title}</h3>
            <p>{c.hint}</p>
            {rows.map(r => {
              const isTotal = c.key === 'interested'
              const ok = isTotal && r.interested >= r.min_interested
              return (
                <div key={r.course_id} className="commit-chart__row"
                  title={single ? `${nameOf(r)}: ${r.interested}, mínimo ${r.min_interested}` : `${nameOf(r)}: ${r.interested} en total, ${r.sure} sí o sí, ${r.optional} opcional`}>
                  <span className="commit-chart__name"><CourseName name={r.course_name} code={r.course_code} />{isTotal && r.has_letter && <> <LetterTag /></>}</span>
                  <span className={`commit-chart__value ${ok ? 'is-ok' : ''}`}>{r[c.key]}{isTotal && <small>/{r.min_interested}</small>}</span>
                  <span className="commit-chart__track">
                    <span className={`commit-chart__bar is-${c.key} ${ok ? 'is-ok' : ''}`} style={{ width: `${(r[c.key] / max) * 100}%` }} />
                    {isTotal && <span className="commit-chart__min" style={{ left: `${(r.min_interested / max) * 100}%` }} />}
                  </span>
                </div>
              )
            })}
          </div>
        ))}
      </div>
      {unmarked > 0 && (
        <p className="commit-charts__note">
          El total incluye {unmarked} {unmarked === 1 ? 'elección' : 'elecciones'} que todavía no se {unmarked === 1 ? 'marca' : 'marcan'} como sí o sí u opcional.
        </p>
      )}
    </section>
  )
}
