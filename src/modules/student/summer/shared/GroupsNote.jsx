/* Con varios grupos SICHA no sabe cuál le tocará al alumno: eso lo define la matrícula de la UNI */
export default function GroupsNote({ teachers }) {
  if (teachers.length < 2) return null
  const what = new Set(teachers).size > 1 ? 'Docentes posibles' : 'Horarios posibles'
  return <p className="u-muted groups-note">{what}: el tuyo lo verás en la matrícula oficial.</p>
}
