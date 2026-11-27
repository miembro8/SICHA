import './Card.css'
export default function Card({ title, actions, children }) {
  return (
    <section className="card">
      {(title || actions) && (
        <header className="card__head">
          {title && <h3 className="card__title">{title}</h3>}
          <div className="card__actions">{actions}</div>
        </header>
      )}
      <div className="card__body">{children}</div>
    </section>
  )
}
