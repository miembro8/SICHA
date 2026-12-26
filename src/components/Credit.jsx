export default function Credit({ className = '' }) {
  return (
    <p className={`credit ${className}`}>
      SICHA · Desarrollado por <strong>Molab</strong> · {new Date().getFullYear()}
    </p>
  )
}
