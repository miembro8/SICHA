import { useEffect, useState } from 'react'
import { getChangeSlots } from '../../../../services/summer.service'
import Spinner from '../../../../components/Spinner'
import SummerPlan from '../plan/SummerPlan'
import SecondSurvey from './SecondSurvey'

/* Después de la decisión final: quien tenía un curso que no llegó al mínimo puede cambiarlo hasta
   la fecha del plazo; los demás ven directamente los cursos que se abren. */
export default function FinalCount(props) {
  const [slots, setSlots] = useState(null)
  useEffect(() => {
    getChangeSlots(props.period.id).then(setSlots).catch(() => setSlots(0))
  }, [props.period.id])

  if (slots === null) return <Spinner />
  return slots > 0 ? <SecondSurvey {...props} mode="change" /> : <SummerPlan {...props} mode="result" />
}
