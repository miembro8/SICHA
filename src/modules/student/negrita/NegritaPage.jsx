import Card from '../../../components/Card'
import { NEGRITA_ASSISTANTS } from './negrita.config'
import { SEASON, SEASON_CLASS, NEGRITA_IMG } from '../../../config/season'
import Fireworks from '../../../components/Fireworks'
import './negrita.css'

const TELEGRAM_URL = 'https://t.me/SichaNegritaBot'

export default function NegritaPage() {
  return (
    <div className="negrita">
      <section className={`negrita__hero ${SEASON_CLASS}`}>
        <Fireworks />
        <div className="negrita__hero-text">
          <p className="negrita__eyebrow">Asistente virtual · FIEECS</p>
          <h1>{SEASON ? `${SEASON.hello} Soy Negrita.` : 'Hola, soy Negrita.'} <span className="serif-accent ai-text">¿En qué te ayudo?</span></h1>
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

      {/* Bot de Telegram: @SichaNegritaBot (supabase/functions/telegram-negrita) */}
      <section className="negrita__telegram" id="telegram">
        <div className="negrita__telegram-text">
          <span className="negrita__badge">Gratis · Telegram</span>
          <h2>Negrita también en <span className="serif-accent">Telegram.</span></h2>
          <p>
            Pregúntale a Negrita desde Telegram, sin entrar a la web: demanda y cierre del
            sondeo de verano, avisos del ciclo y preguntas frecuentes de matrícula, cursos de
            verano, exámenes, constancias, horas extracurriculares, semilleros y asociaciones.
            Si ya le escribiste, te avisa sola cuando se fija una fecha del sondeo o se abre un curso.
          </p>
          <a className="negrita__tg-btn" href={TELEGRAM_URL} target="_blank" rel="noreferrer noopener">
            Abrir @SichaNegritaBot
          </a>
        </div>
        <a className="negrita__qr" href={TELEGRAM_URL} target="_blank" rel="noreferrer noopener"
          aria-label="Código QR para abrir Negrita en Telegram">
          <img className="negrita__qr-code" src="/telegram-negrita-qr.svg" alt="" />
          <span>Escanéalo con tu celular</span>
        </a>
      </section>
    </div>
  )
}
