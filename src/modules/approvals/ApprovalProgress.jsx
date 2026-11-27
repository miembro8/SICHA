const PHASES = [
  { key: 'teacher',  label: 'Docente',              status: 'draft' },
  { key: 'dept',     label: 'Jefe de departamento', status: 'pending_dept_head' },
  { key: 'director', label: 'Director de escuela',  status: 'pending_director' },
  { key: 'dean',     label: 'Decano',               status: 'pending_dean' }
]

const ORDER = ['draft', 'pending_dept_head', 'pending_director', 'pending_dean', 'approved']

function phaseState(phaseIdx, status, log) {
  // Caso aprobado: todo hecho
  if (status === 'approved') return 'done'

  // Caso rechazado: usamos el log para saber dónde se rechazó
  if (status === 'rejected') {
    const lastReject = [...log].reverse().find(l => l.action === 'reject')
    if (!lastReject) return 'pending'
    const rejectedAtIdx = ORDER.indexOf(lastReject.from_status)
    if (phaseIdx < rejectedAtIdx) return 'done'
    if (phaseIdx === rejectedAtIdx) return 'rejected'
    return 'pending'
  }

  const currentIdx = ORDER.indexOf(status)
  if (phaseIdx < currentIdx)  return 'done'
  if (phaseIdx === currentIdx) return 'current'
  return 'pending'
}

export default function ApprovalProgress({ status, log = [] }) {
  return (
    <div className="approval-progress">
      {PHASES.map((phase, i) => {
        const state = phaseState(i, status, log)
        return (
          <div key={phase.key} className={`approval-progress__step is-${state}`}>
            <div className="approval-progress__dot">
              {state === 'done'     ? '✓'
              : state === 'rejected' ? '✕'
              : i + 1}
            </div>
            <div className="approval-progress__label">{phase.label}</div>
          </div>
        )
      })}
    </div>
  )
}
