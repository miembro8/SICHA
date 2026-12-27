/* Marca de un curso de verano que se abre con carta de los alumnos, aunque no llegue al mínimo */
export default function LetterTag({ children = 'Con carta' }) {
  return <span className="letter-tag">{children}</span>
}

/* Lo que implica para el alumno. `fixed`: ya tiene guardado el curso y no puede quitarlo */
export function LetterNote({ fixed }) {
  return (
    <p className="letter-note">
      <strong>Se abre con carta.</strong> {fixed
        ? 'Tu lugar ya es fijo: no puedes quitar este curso.'
        : 'Si lo eliges y guardas, tu lugar queda fijo y ya no podrás quitarlo.'}
    </p>
  )
}
