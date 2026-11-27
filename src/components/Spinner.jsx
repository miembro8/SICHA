import './Spinner.css'
export default function Spinner({ label = 'Cargando…' }) {
  return (
    <div className="spinner">
      <div className="spinner__dot" />
      <span>{label}</span>
    </div>
  )
}
