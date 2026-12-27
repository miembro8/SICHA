import Card from '../../../../components/Card'
import EmptyState from '../../../../components/EmptyState'

export default function BuildingSchedules({ period }) {
  return (
    <Card title="Horarios en elaboración">
      <div className="alert alert--info">
        La secretaría está armando los horarios de los cursos confirmados.
        Cuando terminen, el tercio estudiantil publica el horario guía.
      </div>

      <EmptyState
        icon="🗓️"
        title="Horarios aún no disponibles"
        description="Vuelve más tarde. Cuando el horario se publique podrás armar y guardar tu horario aquí."
      />
    </Card>
  )
}
