import './EmptyState.css'
export default function EmptyState({ icon = '📭', title, description }) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <div className="empty__title">{title}</div>
      {description && <div className="empty__desc">{description}</div>}
    </div>
  )
}
