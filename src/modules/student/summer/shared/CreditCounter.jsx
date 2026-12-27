/* Suma de créditos de los cursos elegidos ({ credits }) */
export const sumCredits = courses => courses.reduce((total, c) => total + (c.credits ?? 0), 0)

/* Créditos elegidos frente al máximo del verano. `full`: ya no entra ningún otro curso. */
export default function CreditCounter({ courses, max, full }) {
  const used = sumCredits(courses)
  return (
    <span className={`counter ${full ? 'is-full' : ''}`}>
      {used} de {max} créditos · {courses.length} {courses.length === 1 ? 'curso' : 'cursos'}
    </span>
  )
}
