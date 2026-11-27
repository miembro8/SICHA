import Card from '../../../../components/Card'
import Button from '../../../../components/Button'

const OFFICIAL_URL = 'https://matricula-alumno.uni.edu.pe/login'

export default function OfficialEnrollment() {
  return (
    <Card title="Matrícula oficial">
      <div className="alert alert--success">
        El proceso está completo. Ya puedes continuar con la matrícula oficial en el portal de la UNI.
      </div>
      <a href={OFFICIAL_URL} target="_blank" rel="noreferrer">
        <Button variant="accent" style={{ width: '100%', marginTop: 12 }}>
          Ir a matrícula oficial →
        </Button>
      </a>
    </Card>
  )
}
