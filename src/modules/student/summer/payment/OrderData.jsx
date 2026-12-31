import { useEffect, useState } from 'react'
import { getMyOrderData } from '../../../../services/summer.service'
import { getMyData } from '../../../../services/myData.service'
import Card from '../../../../components/Card'
import { prettyPersonName } from '../../../../shared/personName'
import { CONTACT_EMAIL } from '../../../../config/contact'
import '../../data/my-data.css'

/* Los datos con los que saldrá su orden de pago, sin editarlos. No aparece hasta que el administrador los muestra. */
export default function OrderData({ periodId }) {
  const [order, setOrder] = useState(null)
  const [names, setNames] = useState(null)
  useEffect(() => {
    let alive = true
    getMyOrderData(periodId).then(async o => {
      const mine = o && await getMyData()
      if (alive && mine) { setOrder(o); setNames(mine.names) }
    }).catch(() => {})
    return () => { alive = false }
  }, [periodId])
  if (!order) return null

  const rows = [['Nombres', prettyPersonName(names.first_names)], ['Apellido paterno', prettyPersonName(names.paternal_surname)],
    ['Apellido materno', prettyPersonName(names.maternal_surname)], ['DNI', order.document_number], ['Dirección', order.address],
    ['Celular', order.phone], ['Banco', order.bank]]
  return (
    <Card title="Mis datos de orden">
      <dl className="my-data__list">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}
      </dl>
      <p className="u-muted pay__note">Con estos datos saldrá tu orden de pago. Aquí no se editan: si algo está mal, escribe cuanto antes a <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
    </Card>
  )
}
