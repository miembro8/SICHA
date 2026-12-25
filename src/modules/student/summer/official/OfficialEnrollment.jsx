import Card from '../../../../components/Card'
import Button from '../../../../components/Button'

export const DEFAULT_ENROLLMENT_URL = 'https://matricula-alumno.uni.edu.pe/login'

/* La matrícula oficial la hace la UNI; SICHA enlaza al portal. En verano no se muestra fecha:
   no se sabe con anticipación. */
export function EnrollmentNotice({ period, note }) {
  const url = period?.enrollment_url || DEFAULT_ENROLLMENT_URL
  const opens = period?.enrollment_opens_at ? new Date(period.enrollment_opens_at) : null
  const isSummer = period?.type === 'verano'
  const isOpen = !opens || opens <= new Date()
  return (
    <Card title="Matrícula oficial (la hace la UNI)">
      <p style={{ marginTop: 0 }}>
        {isSummer ? 'La fecha la decide la UNI: revisa su página.' : opens
          ? (isOpen
              ? <>La matrícula oficial ya está abierta desde el <strong>{opens.toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' })}</strong></>
              : <>La matrícula oficial abre el <strong>{opens.toLocaleString('es-PE', { dateStyle: 'long', timeStyle: 'short' })}</strong></>)
          : <>La fecha de la matrícula oficial aún no se anuncia.</>}
        {' '}{note ?? 'Allí la UNI asigna tu sección real. Usa tu horario guía como referencia.'}
      </p>
      <a href={url} target="_blank" rel="noreferrer">
        <Button variant="accent" style={{ width: '100%' }}>Ir a la página oficial de matrícula ↗</Button>
      </a>
    </Card>
  )
}

export default function OfficialEnrollment({ period }) {
  return <EnrollmentNotice period={period} />
}
