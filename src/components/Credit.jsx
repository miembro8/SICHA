export default function Credit({ className = '' }) {
  return (
    <p className={`credit ${className}`}>
      SICHA · Desarrollado por <strong>Helfer Molina</strong> · {new Date().getFullYear()}
    </p>
  )
}
