import { formatTime } from '../../shared/schedule/time'
import './schedule-kit.css'

export default function ConflictReport({ analysis, saved }) {
  if (!analysis) return null

  return (
    <div>
      <h3 className="sched-page__title">Validación de cruces</h3>

      <div className={`report__banner ${analysis.valid ? 'is-ok' : 'is-bad'}`}>
        {analysis.valid ? '✓ Horario válido' : '✗ Cruces no permitidos'}
      </div>

      {analysis.rules.map(rule => (
        <div key={rule.key} className="report__rule">
          <span className={`report__dot ${rule.passed ? 'is-ok' : 'is-bad'}`}>
            {rule.passed ? '✓' : '✕'}
          </span>
          <div>
            <div className="report__rule-title">{rule.label}</div>
            <div className="report__rule-detail">{rule.detail}</div>
          </div>
        </div>
      ))}

      {analysis.conflicts.length > 0 && (
        <>
          <h4 style={{ margin: '16px 0 8px', fontSize: 13, color: 'var(--c-warning-text)' }}>
            Solapamientos detectados ({analysis.conflicts.length})
          </h4>
          {analysis.conflicts.map((c, i) => (
            <div key={i} className="report__conflict">
              <strong>
                {c.a.course} · {c.a.section} ↔ {c.b.course} · {c.b.section}
              </strong>
              <div>
                {c.a.day} · {formatTime(c.a.start)}–{formatTime(c.a.end)}
                {' '}({c.a.category})
              </div>
              <div>
                {c.b.day} · {formatTime(c.b.start)}–{formatTime(c.b.end)}
                {' '}({c.b.category})
              </div>
              <div style={{ marginTop: 4 }}>
                <b>{c.hours.toFixed(1)} h</b> de cruce · tipo <b>{c.type}</b>
              </div>
            </div>
          ))}
        </>
      )}

      {saved && (
        <div className="alert alert--success" style={{ marginTop: 12 }}>
          Horario guardado como predeterminado
          {saved.createdAt && (
            <div style={{ fontSize: 11, marginTop: 4 }}>
              Última actualización: {new Date(saved.createdAt).toLocaleString()}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
