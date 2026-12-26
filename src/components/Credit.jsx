export default function Credit({ className = '' }) {
  return (
    <p className={`credit ${className}`}>
      SICHA · Desarrollado por <strong>MoLab</strong> · {new Date().getFullYear()}
    </p>
  )
}
