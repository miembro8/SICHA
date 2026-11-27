import { useEffect, useState } from 'react'
import { getMyDebtStatus } from '../../../../services/regular.service'
import Card from '../../../../components/Card'
import Spinner from '../../../../components/Spinner'
import '../regular.css'

export default function DebtsPage() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const s = await getMyDebtStatus()
        if (mounted) setStatus(s)
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setBusy(false)
      }
    })()
    return () => { mounted = false }
  }, [])

  if (busy) return <Spinner label="Verificando deudas…" />
  if (error) return <div className="alert alert--error">{error}</div>

  if (!status.is_debtor) {
    return (
      <Card title="Verificación de deudas">
        <div className="debt-ok">
          <span style={{ fontSize: 24 }}>✅</span>
          <div>
            <strong>Sin deudas pendientes</strong>
            <div style={{ fontSize: 12, marginTop: 2 }}>
              No registras adeudos con la universidad. Puedes continuar con tus procesos de matrícula.
            </div>
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card title="Verificación de deudas">
      <div className="debt-block">
        <h3 className="debt-block__title">
          <span>⚠️</span> Registras deuda pendiente
        </h3>
        <div className="debt-block__body">
          Mientras tengas adeudos activos no podrás completar tu prematrícula.
          Regulariza tu situación en Secretaría o en la oficina correspondiente.
        </div>

        <div className="debt-block__amount">
          S/ {Number(status.total_amount).toFixed(2)}
        </div>

        <div className="debt-block__items">
          {status.items.map((it, i) => (
            <div key={i} className="debt-block__item">
              <span>{it.concept}</span>
              <span style={{ fontWeight: 600 }}>
                S/ {Number(it.amount).toFixed(2)} {it.currency}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}
