import { CONTACT_EMAIL } from '../config/contact'

const mail = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>

/* Marca de un curso de verano que se abre con carta de los alumnos, aunque no llegue al mínimo */
export default function LetterTag({ children = 'Con carta' }) {
  return <span className="letter-tag">{children}</span>
}

/* Lo que implica para el alumno.
   status: 'fixed' (está en la carta, no puede quitarlo) | 'unsigned' (lo eligió y falta en la carta) | 'new' (todavía no lo guarda).
   `canChange`: el sondeo está abierto. */
export function LetterNote({ status, canChange = true }) {
  if (status === 'unsigned') {
    return (
      <div className="alert alert--warning letter-unsigned">
        <strong>Faltas en la carta.</strong> Este curso se abre con carta y todavía no cuentas en él. Envía a {mail} la
        carta completa, donde ya figures entre quienes piden el curso y asumen el precio, antes de que cierre el
        sondeo 2; si no llega, sales del curso. Cuando el tercio estudiantil la confirme, tu lugar queda fijo.
        {canChange && ' Mientras tanto puedes quitarlo.'}
      </div>
    )
  }
  return (
    <p className="letter-note">
      <strong>Se abre con carta.</strong> {status === 'fixed'
        ? 'Tu lugar ya es fijo: no puedes quitar este curso.'
        : canChange && <>Si lo eliges, tendrás que enviar a {mail} la carta completa contigo incluido: cuando se confirme, cuentas en el curso y tu lugar queda fijo.</>}
    </p>
  )
}
