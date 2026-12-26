const ACTION_LABEL = {
  submit:  'Enviado como final',
  approve: 'Aprobado (antes había revisión)',
  reject:  'Rechazado',
  return:  'Devuelto para corregir'
}

const ROLE_LABEL = {
  secretary: 'Secretaría',
  teacher:   'Docente',
  dept_head: 'Jefe de departamento (antes)',
  director:  'Director de escuela (antes)',
  dean:      'Decano (antes)',
  admin:     'Administrador'
}

export default function ApprovalTimeline({ log = [] }) {
  if (log.length === 0) {
    return (
      <p className="u-muted" style={{ fontSize: 13 }}>
        Aún no hay movimientos registrados.
      </p>
    )
  }

  return (
    <ul className="timeline">
      {log.map(entry => (
        <li key={entry.id} className={`timeline__item is-${entry.action}`}>
          <span className="timeline__dot" />
          <div className="timeline__head">
            <strong>{ACTION_LABEL[entry.action] ?? entry.action}</strong>
            <span className="timeline__role">
              {ROLE_LABEL[entry.actor_role] ?? entry.actor_role}
            </span>
          </div>
          <div className="timeline__date">
            {entry.actor_name} · {new Date(entry.created_at).toLocaleString()}
          </div>
          {entry.comment && (
            <div className="timeline__comment">{entry.comment}</div>
          )}
        </li>
      ))}
    </ul>
  )
}
