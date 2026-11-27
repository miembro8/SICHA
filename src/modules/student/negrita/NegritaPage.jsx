import Card from '../../../components/Card'
import { NEGRITA_ASSISTANTS } from './negrita.config'
import './negrita.css'

export default function NegritaPage() {
  return (
    <div className="negrita">
      <div className="negrita__hero">
        <h1>Conoce a la asistente virtual Negrita</h1>
        <p>
          Elige el asistente especializado según el tema que necesites resolver.
        </p>
      </div>

      <Card title="Asistentes disponibles">
        <div className="negrita__grid">
          {NEGRITA_ASSISTANTS.map(a => (
            <a
              key={a.key}
              href={a.url}
              target="_blank"
              rel="noreferrer noopener"
              className="negrita__card"
            >
              <div className="negrita__icon">{a.icon}</div>
              <div className="negrita__card-title">{a.title}</div>
              <div className="negrita__card-desc">{a.description}</div>
              <div className="negrita__card-cta">Abrir asistente</div>
            </a>
          ))}
        </div>
      </Card>
    </div>
  )
}
