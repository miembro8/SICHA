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
            No necesitas hacer nada por ahora. Los docentes están armando el horario
            de los cursos que se abren; te avisaremos cuando empiece el sondeo 2 para que lo veas y decidas de nuevo.
          </p>
        </Card>

        <Card title="Tu sondeo enviado" style={{ marginTop: 16 }}>
          <EmptyState
            icon="📋"
            title="Sondeo registrado"
            description="Ya no se pueden cambiar los cursos. En el sondeo 2 verás aquí el docente y el horario de los cursos que podrían abrirse."
          />
        </Card>
      </div>

      <aside>
        <DemandPanel periodId={period.id} schoolId={profile?.school_id} />
      </aside>
    </div>
  )
}
