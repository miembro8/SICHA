import { useEffect, useState } from 'react'
import { getMyOrderData, getSummerContact } from '../../../../services/summer.service'
import { getMyData } from '../../../../services/myData.service'
import Card from '../../../../components/Card'
import { prettyPersonName } from '../../../../shared/personName'
import { CONTACT_EMAIL } from '../../../../config/contact'
import '../../data/my-data.css'

/* Los datos con los que saldrá su orden de pago, sin editarlos. No aparece hasta que el administrador los muestra. */
export default function OrderData({ periodId }) {
  const [order, setOrder] = useState(null)
  const [names, setNames] = useState(null)
  const [phone, setPhone] = useState(null)        // WhatsApp para corregir
  useEffect(() => {
    let alive = true
    getMyOrderData(periodId).then(async o => {
      const mine = o && await getMyData()
      if (!alive || !mine) return
      setOrder(o); setNames(mine.names)
      const contact = await getSummerContact().catch(() => null)
      if (alive) setPhone(contact)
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
      <p className="u-muted pay__note">Con estos datos saldrá tu orden de pago. Aquí no se editan. ¿Algo está mal? Escribe cuanto antes, con tu código y el dato correcto:</p>
      <div className="pay__contact">
        <a className="btn btn--ghost btn--sm" href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Corregir mis datos de orden')}`}>{CONTACT_EMAIL}</a>
        {phone && <a className="btn btn--ghost btn--sm" href={`https://wa.me/51${phone}?text=${encodeURIComponent('Hola, quiero corregir mis datos de orden de SICHA. Mi código es ')}`} target="_blank" rel="noopener noreferrer">WhatsApp {phone} ↗</a>}
      </div>
    </Card>
  )
}
