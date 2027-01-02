import LegalPage from './LegalPage'
import { CONTACT_EMAIL } from '../../config/contact'

export default function Privacy() {
  return (
    <LegalPage title="Privacidad en SICHA" updated="30 de diciembre de 2026">
      <p>
        SICHA ayuda a los estudiantes y a la secretaría de la FIEECS-UNI a coordinar cursos y horarios.
        No reemplaza la matrícula oficial. Aquí explicamos qué datos guarda y para qué.
      </p>

      <h2>Qué datos guardamos</h2>
      <ul>
        <li><strong>Para entrar:</strong> Google nos da tu nombre, tu correo UNI y tu foto de perfil. No vemos tu contraseña, tus correos ni tus archivos.</li>
        <li><strong>Si eres estudiante:</strong> tu código, tu escuela y tus créditos aprobados, según las listas de la facultad.</li>
        <li><strong>Si sigues en un curso de verano:</strong> si confirmaste o descartaste cada curso y si ya se confirmó tu formulario y, si no, el motivo. Tu DNI, dirección, celular, banco y consentimiento de pago firmado los envías en un formulario de Google. SICHA guarda el DNI, la dirección, el celular y el banco para generar tu orden de pago y mostrártelos en «Ciclo de verano»: en SICHA solo los ven tú y el tercio estudiantil, y se borran al terminar el verano. Del consentimiento firmado, SICHA guarda solo el enlace: el archivo queda en Google Drive.</li>
        <li><strong>Si avisas un error en «Mis datos»:</strong> lo que indicas sobre tu nombre y tu escuela, hasta que se revise.</li>
        <li><strong>Si le escribes a Negrita en Telegram:</strong> solo el número de tu chat, para enviarte avisos. No guardamos tus mensajes. Si pulsas «Conectar mi Telegram», relacionamos ese chat con tu cuenta para avisarte lo que es solo para ti; puedes desconectarlo cuando quieras. Con /silenciar dejas de recibir avisos.</li>
        <li><strong>Lo que haces en SICHA:</strong> tus respuestas a los sondeos, los pedidos de cambio con su motivo, los horarios que guardas o propones y tus avisos. También queda un registro de los cambios, para poder revisarlos.</li>
      </ul>
      <p>Los horarios también muestran el nombre del docente de cada curso.</p>

      <h2>Para qué los usamos</h2>
      <p>
        Para saber quién eres, mostrarte los cursos que te corresponden, estimar cuántos estudiantes
        llevarían cada curso, coordinar horarios, generar tu orden de pago del verano y mejorar la planificación de los siguientes ciclos.
        No vendemos tus datos ni los usamos para publicidad.
      </p>

      <h2>Quién los ve</h2>
      <ul>
        <li><strong>Otros estudiantes:</strong> no ven tus datos ni tus respuestas; solo totales por curso.</li>
        <li><strong>Secretaría:</strong> arma los horarios. No ve tus créditos, tu correo ni tus respuestas. Del sondeo de verano solo ve totales por curso, y de los pedidos de cambio, cuántos estudiantes piden cada uno y los motivos, sin nombres.</li>
        <li><strong>Tercio estudiantil:</strong> gestiona SICHA. Puede ver tus datos, como tus créditos, tus respuestas al sondeo y tus horarios guardados, para coordinar los cursos y horarios, y lo que envías en el formulario para tu orden de pago.</li>
        <li><strong>El área de la facultad que genera las órdenes de pago:</strong> recibe la lista de quienes siguen en cada curso de verano, con sus nombres, su código, los datos que enviaron en el formulario y el monto.</li>
      </ul>

      <h2>Dónde se guardan</h2>
      <p>
        En Supabase, en servidores de São Paulo, Brasil. La página se publica con Cloudflare y usa
        letras de Google Fonts, por lo que esos servicios reciben datos técnicos de tu conexión, como
        tu dirección IP. Lo que envías en el formulario de la orden de pago queda en Google, en la cuenta
        del tercio estudiantil que lo creó. En tu navegador guardamos tu sesión y si prefieres el modo claro u oscuro.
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
