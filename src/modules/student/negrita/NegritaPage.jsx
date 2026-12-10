import Card from '../../../components/Card'
import { NEGRITA_ASSISTANTS } from './negrita.config'
import { CHRISTMAS, NEGRITA_IMG, NEGRITA_AVATAR } from '../../../config/season'
import './negrita.css'

export default function NegritaPage() {
  return (
    <div className="negrita">
      <section className={`negrita__hero ${CHRISTMAS ? 'is-xmas' : ''}`}>
        <div className="negrita__hero-text">
          <p className="negrita__eyebrow">Asistente virtual · FIEECS</p>
          <h1>{CHRISTMAS ? '¡Felices fiestas! Soy Negrita.' : 'Hola, soy Negrita.'} <span className="serif-accent ai-text">¿En qué te ayudo?</span></h1>
          <p>
            Elige el tema de tu consulta y te llevo al asistente especializado.
            Respondo sobre matrícula, trámites y la vida en la facultad.
          </p>
        </div>
        <img className="negrita__mascot" src={NEGRITA_IMG} alt="Negrita, la mascota asistente de SICHA" />
      </section>

      <Card title="Asistentes disponibles">
        <div className="negrita__grid">
          {NEGRITA_ASSISTANTS.map((a, i) => (
            <a key={a.key} href={a.url} target="_blank" rel="noreferrer noopener" className="negrita__card">
              <div className="negrita__num">{String(i + 1).padStart(2, '0')}</div>
              <div className="negrita__card-title">{a.title}</div>
              <div className="negrita__card-desc">{a.description}</div>
              <div className="negrita__card-cta">Abrir asistente</div>
            </a>
          ))}
        </div>
      </Card>

      {/* Espacio reservado para el futuro bot de Telegram */}
      <section className="negrita__telegram" id="telegram">
        <div className="negrita__telegram-text">
          <span className="negrita__badge">Gratis · Telegram · Próximamente</span>
          <h2>Negrita también en <span className="serif-accent">Telegram.</span></h2>
          <p>
            Muy pronto podrás hacerle preguntas puntuales a Negrita desde Telegram,
            sin entrar a la web: fechas de matrícula, estado del sondeo y avisos del ciclo.
          </p>
          <button type="button" className="negrita__tg-btn" disabled>Abrir en Telegram</button>
        </div>
        <div className="negrita__qr" aria-hidden="true">
          <img src={NEGRITA_AVATAR} alt="" />
          <span>El código QR del bot aparecerá aquí</span>
        </div>
      </section>
    </div>
  )
}
