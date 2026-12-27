import LegalPage from './LegalPage'
import { CONTACT_EMAIL } from '../../config/contact'

export default function Terms() {
  return (
    <LegalPage title="Condiciones de uso" updated="26 de diciembre de 2026">
      <ul>
        <li>SICHA es una herramienta gratuita para coordinar cursos y horarios de la FIEECS-UNI. Pueden entrar los estudiantes y el personal de secretaría que figuran en sus listas.</li>
        <li><strong>No es la matrícula oficial.</strong> Responder un sondeo o guardar un horario no te matricula ni te reserva una vacante. La matrícula se hace en el sistema de la UNI.</li>
        <li>Los horarios y los cursos por abrir pueden cambiar. Confirma siempre la información oficial.</li>
        <li>Usa solo tu propia cuenta y da respuestas verdaderas: con ellas se decide qué cursos se abren.</li>
        <li>El tercio estudiantil puede desactivar una cuenta que se use mal.</li>
        <li>Si tienes dudas o problemas con SICHA, escribe a <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</li>
      </ul>
    </LegalPage>
  )
}
