import { SEASON } from '../config/season'
import Snowfall from './Snowfall'
import Confetti from './Confetti'

// Efecto de fondo de la temporada: nieve en Navidad, confeti en Año Nuevo.
export default function SeasonEffects() {
  if (SEASON?.key === 'navidad') return <Snowfall />
  if (SEASON?.key === 'anio-nuevo') return <Confetti />
  return null
}
