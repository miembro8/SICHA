import LegalPage from './LegalPage'
import { CONTACT_EMAIL } from '../../config/contact'

export default function Privacy() {
  return (
    <LegalPage title="Privacidad en SICHA" updated="26 de diciembre de 2026">
      <p>
        SICHA ayuda a los estudiantes y a la secretaría de la FIEECS-UNI a coordinar cursos y horarios.
        No reemplaza la matrícula oficial. Aquí explicamos qué datos guarda y para qué.
      </p>

      <h2>Qué datos guardamos</h2>
      <ul>
        <li><strong>Para entrar:</strong> Google nos da tu nombre, tu correo UNI y tu foto de perfil. No vemos tu contraseña, tus correos ni tus archivos.</li>
        <li><strong>Si eres estudiante:</strong> tu código, tu escuela y tus créditos aprobados, según las listas de la facultad.</li>
        <li><strong>Si eres docente:</strong> los cursos, secciones y horarios que dictas. No necesitas cuenta.</li>
        <li><strong>Si le escribes a Negrita en Telegram:</strong> solo el número de tu chat, para enviarte avisos. No guardamos tu nombre ni tus mensajes, ni lo relacionamos con tu cuenta. Con /silenciar dejas de recibirlos.</li>
        <li><strong>Lo que haces en SICHA:</strong> tus respuestas a los sondeos, los pedidos de cambio con su motivo, los horarios que guardas o propones y tus avisos. También queda un registro de los cambios, para poder revisarlos.</li>
      </ul>

      <h2>Para qué los usamos</h2>
      <p>
        Para saber quién eres, mostrarte los cursos que te corresponden, estimar cuántos estudiantes
        llevarían cada curso, coordinar horarios y mejorar la planificación de los siguientes ciclos.
        No vendemos tus datos ni los usamos para publicidad.
      </p>

      <h2>Quién los ve</h2>
      <ul>
        <li><strong>Otros estudiantes:</strong> no ven tus datos ni tus respuestas; solo totales por curso.</li>
        <li><strong>Secretaría:</strong> arma los horarios. No ve tus créditos, tu correo ni tus respuestas. Del sondeo de verano solo ve totales por curso, y de los pedidos de cambio, cuántos estudiantes piden cada uno y los motivos, sin nombres.</li>
        <li><strong>Docentes:</strong> no entran a SICHA. Su nombre aparece en los horarios.</li>
        <li><strong>El administrador de SICHA:</strong> ve toda la información, incluidos los créditos de cada estudiante, sus respuestas al sondeo y sus horarios guardados, para gestionar la plataforma.</li>
      </ul>

      <h2>Dónde se guardan</h2>
      <p>
        En Supabase, en servidores de São Paulo, Brasil. La página se publica con Cloudflare y usa
        letras de Google Fonts, por lo que esos servicios reciben datos técnicos de tu conexión, como
        tu dirección IP. En tu navegador guardamos tu sesión y si prefieres el modo claro u oscuro.
      </p>

      <h2>Cuánto tiempo y qué puedes pedir</h2>
      <p>
        Conservamos la información de ciclos anteriores para analizar la demanda de cursos.
        Puedes pedir ver, corregir o borrar tus datos
        escribiendo a <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
      </p>
    </LegalPage>
  )
}
