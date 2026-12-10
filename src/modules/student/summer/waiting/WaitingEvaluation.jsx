import Card from '../../../../components/Card'
import EmptyState from '../../../../components/EmptyState'
import DemandPanel from '../shared/DemandPanel'

export default function WaitingEvaluation({ period, profile }) {
  return (
    <div className="summer__grid">
      <div>
        <Card title="2. Cursos en evaluación">
          <div className="alert alert--info">
            Tu sondeo fue enviado correctamente. Secretaría está evaluando
            la viabilidad de los cursos según la demanda registrada.
          </div>

          <p className="u-muted" style={{ fontSize: 13, marginTop: 12 }}>
            No necesitas hacer nada por ahora. Recibirás la lista de cursos
            confirmados cuando termine la evaluación.
          </p>
        </Card>

        <Card title="Tu sondeo enviado" style={{ marginTop: 16 }}>
          <EmptyState
            icon="📋"
            title="Sondeo registrado"
            description={`Registrado el ${new Date().toLocaleDateString()}. Puedes revisar tu historial en el siguiente ciclo.`}
          />
        </Card>
      </div>

      <aside>
        <DemandPanel periodId={period.id} schoolId={profile?.school_id} />
      </aside>
    </div>
  )
}
