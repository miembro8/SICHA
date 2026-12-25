const OPTIONS = [['seguro', 'Sí o sí'], ['opcional', 'Opcional']]

/* ¿El alumno llevará el curso sí o sí, o es opcional? Se usa en los dos sondeos. */
export default function CommitmentPicker({ id, courseName, value, disabled, onChange }) {
  return (
    <div className="commit-picker" role="radiogroup" aria-label={`¿Llevarás ${courseName} sí o sí?`}>
      {OPTIONS.map(([option, label]) => (
        <label key={option} className={value === option ? 'is-on' : ''}>
          <input type="radio" name={`commit-${id}`} checked={value === option}
            disabled={disabled} onChange={() => onChange(option)} />
          {label}
        </label>
      ))}
    </div>
  )
}
