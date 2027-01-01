/* Una fila del resultado de un Excel: cuántos, qué les pasa y, si hace falta, el detalle */
export default function ReviewGroup({ tone, count, title, children }) {
  return (
    <li className={tone}>
      <strong className="pay-review__count">{count}</strong>
      <div><strong>{title}</strong>{children && <div className="admin__muted">{children}</div>}</div>
    </li>
  )
}
