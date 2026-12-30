import { useEffect, useState } from 'react'
import {
  setPeriodState, openPaymentDirect, publishSchedule, updatePeriod, getPublishReadiness, getScheduleGaps, getPeriodHistory, listScheduleVersions, closePayment
} from '../../services/admin.service'
import Button from '../../components/Button'
import { prettyCourseName } from '../../shared/courseName'
import { prettyPersonName } from '../../shared/personName'
import FinalDecision from './FinalDecision'
import { DEFAULT_ENROLLMENT_URL } from '../student/summer/official/OfficialEnrollment'
import { SUMMER_STAGES, stageIndex, isSummerFinal } from './summerStages'
import { toLocal, fromLocal, shortDate } from './localDate'

const isFuture = iso => Boolean(iso) && new Date(iso) > new Date()

// Menos de un día para responder casi siempre es un error al escribir la fecha, y el cierre no se deshace
const DAY = 24 * 60 * 60 * 1000
const isShortNotice = iso => isFuture(iso) && new Date(iso) - new Date() < DAY
function timeLeft(iso) {
  const min = Math.max(1, Math.ceil((new Date(iso) - new Date()) / 60000))
  const unit = (n, one, many) => `${n} ${n === 1 ? one : many}`
  return min < 60 ? unit(min, 'minuto', 'minutos') : unit(Math.floor(min / 60), 'hora', 'horas')
}

const DATES = {
  survey_closes_at:       { label: 'Cierre del sondeo 1', help: 'Al llegar la fecha se cierra solo (puede tardar un minuto). Sin fecha, lo cierras tú.' },
  confirmation_closes_at: { label: 'Cierre del sondeo 2', help: 'Al llegar la fecha se cierra solo (puede tardar un minuto). Sin fecha, lo cierras tú.' },
  change_closes_at:       { label: 'Plazo para cambiar de curso', help: 'Solo para los alumnos de un curso que no se abre. Empieza cuando abres el plazo, después de cerrar el sondeo 2: desde ahí y hasta esta fecha pueden pasar a otro o decidir no llevar ninguno. Los alumnos ven esta fecha desde el sondeo 2. Si todos los cursos se abren, no se usa.' },
  payment_closes_at:      { label: 'Cierre de la confirmación final', help: 'Hasta esta fecha marcas a quienes firmaron su consentimiento y ellos llenan sus datos, o se retiran. Deja tiempo para las dos cosas. Al llegar se cierra sola (puede tardar un minuto).' }
}
// Qué fecha sirve en cada etapa
const DATE_OF = {
  configuracion: 'survey_closes_at', sondeo_abierto: 'survey_closes_at',
  cursos_en_evaluacion: 'confirmation_closes_at', confirmacion_final: 'confirmation_closes_at',
  sondeo_2_cerrado: 'change_closes_at', cursos_confirmados: 'change_closes_at', confirmacion_pago: 'payment_closes_at'
}

/* Botón que pide confirmar antes de avanzar, porque avisa a otras personas */
function ConfirmButton({ label, yes = 'Sí, continuar', ask, variant = 'primary', disabled, onConfirm, children }) {
  const [asking, setAsking] = useState(false)
  if (!asking) return <Button variant={variant} disabled={disabled} onClick={() => setAsking(true)}>{label}</Button>
  return (
    <div className="stage-confirm" role="group" aria-label={label}>
      <strong>{label}</strong>
      {ask && <p>{ask}</p>}
      {children}
      <div className="stage-confirm__actions">
        <Button variant="primary" disabled={disabled} onClick={() => { setAsking(false); onConfirm() }}>{yes}</Button>
        <Button variant="ghost" onClick={() => setAsking(false)}>Cancelar</Button>
      </div>
    </div>
  )
}

function DateField({ p, field, busy, run }) {
  const [value, setValue] = useState(toLocal(p[field]))
  const { label, help } = DATES[field]
  // El plazo de cambio empieza después del sondeo 2: no puede vencer antes de que cierre
  const tooEarly = field === 'change_closes_at' && value && p.confirmation_closes_at
    && new Date(fromLocal(value)) <= new Date(p.confirmation_closes_at)
  return (
    <div className="form-row">
      <label className="form-label" htmlFor={field}>{label}</label>
      <div className="admin__row">
        <input id={field} className="form-input" type="datetime-local" value={value} disabled={busy} onChange={e => setValue(e.target.value)} />
        <Button size="sm" variant="ghost" disabled={busy || tooEarly || value === toLocal(p[field])}
          onClick={() => run(() => updatePeriod(p.id, { [field]: fromLocal(value) }))}>Guardar</Button>
      </div>
      <span className="admin__muted">{help}</span>
      {tooEarly && (
        <div className="alert alert--error" role="alert">
          Tiene que ser después del cierre del sondeo 2 ({shortDate(p.confirmation_closes_at)}).
        </div>
      )}
      {field === 'payment_closes_at' && isShortNotice(fromLocal(value)) && (
        <div className="alert alert--error" role="alert">
          <strong>Los alumnos tendrían solo {timeLeft(fromLocal(value))} para responder.</strong> Quien no esté confirmado o no llene sus datos sale de la lista, salvo en un curso con carta, y los cursos que queden bajo su mínimo se cierran, salvo los que tienen carta. No se deshace.
        </div>
      )}
    </div>
  )
}

function AdvanceField({ p, busy, run }) {
  return (
    <div className="form-row">
      <span className="form-label">Adelantar cursos</span>
      <div className="admin__row">
        <span className={`admin__state ${p.allow_advance ? 'is-active' : ''}`}>{p.allow_advance ? 'Habilitado' : 'Deshabilitado'}</span>
        <Button size="sm" variant="ghost" disabled={busy}
          onClick={() => run(() => updatePeriod(p.id, { allow_advance: !p.allow_advance }))}>
          {p.allow_advance ? 'Deshabilitar' : 'Habilitar'}
        </Button>
      </div>
      <span className="admin__muted">
        {p.allow_advance
          ? 'Cada alumno ve también los cursos del ciclo siguiente a su ciclo relativo y puede elegir solo uno de ellos; en 5.º también puede ser un electivo. Si lo deshabilitas, los cursos ya elegidos se conservan.'
          : 'Cada alumno ve cursos solo hasta su ciclo relativo actual.'}
      </span>
    </div>
  )
}

/* Solo el enlace: la UNI no anuncia la fecha con anticipación */
function EnrollmentField({ p, busy, run }) {
  const [url, setUrl] = useState(p.enrollment_url ?? '')
  return (
    <div className="form-row">
      <label className="form-label" htmlFor="enroll-url">Enlace de la matrícula oficial UNI (opcional)</label>
      <div className="admin__row">
        <input id="enroll-url" className="form-input" type="url" placeholder={DEFAULT_ENROLLMENT_URL} value={url} disabled={busy}
          onChange={e => setUrl(e.target.value)} />
        <Button size="sm" variant="ghost" disabled={busy || url.trim() === (p.enrollment_url ?? '')}
          onClick={() => run(() => updatePeriod(p.id, { enrollment_url: url.trim() || null }))}>Guardar</Button>
      </div>
      <span className="admin__muted">
        Los alumnos ven un botón a esa página junto a su horario guía. Si lo dejas vacío, el botón lleva a {DEFAULT_ENROLLMENT_URL}.
      </span>
    </div>
  )
}

/* Sondeo 2 abierto: qué cursos se quedarían sin horario al cerrar */
function ScheduleGaps({ gaps }) {
  if (!gaps) return <span className="admin__muted">Revisando los horarios…</span>
  const { missing, missingCount, readyCount } = gaps
  if (missingCount + readyCount === 0) return <p className="admin__muted">Todavía no abres ningún curso.</p>
  return (
    <>
      {missingCount > 0 && (
        <div className="alert alert--warning">
          <span><strong>{missingCount === 1 ? 'A 1 curso le falta horario.' : `A ${missingCount} cursos les falta horario.`}</strong> Al cerrar el sondeo 2, los horarios quedan fijos.</span>
        </div>
      )}
      <ul className="stage-checks">
        {missing.map(m => (
          <li key={`${m.course_id}-${m.teacher_name}`} className="is-pending">
            <strong>{m.course_name}</strong> ({m.teacher_name ? prettyPersonName(m.teacher_name) : 'sin docente'}): {
              m.status === 'en_revision' ? 'lo devolviste y falta que lo comparta otra vez' : 'la secretaría no lo ha compartido'}
          </li>
        ))}
        {readyCount > 0 && <li className="is-ok">{readyCount === 1 ? '1 curso ya tiene horario' : `${readyCount} cursos ya tienen horario`}</li>}
      </ul>
      {missingCount > 0 && <span className="admin__muted">Un día antes del cierre, SICHA les avisa a ti y a la secretaría si aún falta alguno.</span>}
    </>
  )
}

/* Lo que falta, al confirmar el cierre del sondeo 2 */
function CloseWarnings({ gaps, noChangeDate }) {
  return (
    <>
      {gaps?.missingCount > 0 && (
        <div className="alert alert--warning" style={{ display: 'block' }}>
          <strong>Falta el horario de {gaps.missingCount === 1 ? '1 curso' : `${gaps.missingCount} cursos`}:</strong>
          <ul style={{ margin: '4px 0 6px 18px' }}>
            {gaps.missing.map(m => (
              <li key={`${m.course_id}-${m.teacher_name}`}>{m.course_name} ({m.teacher_name ? prettyPersonName(m.teacher_name) : 'sin docente'})</li>
            ))}
          </ul>
          Si cierras, la secretaría podrá completar solo {gaps.missingCount === 1 ? 'ese' : 'esos'}.
        </div>
      )}
      {noChangeDate && <div className="alert alert--warning">Todavía no pones el «Plazo para cambiar de curso».</div>}
    </>
  )
}

/* Antes de la confirmación final: el alumno acepta curso, horario y precio, así que todo tiene que estar listo */
function OpenPayment({ p, busy, run }) {
  const [readiness, setReadiness] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    getPublishReadiness(p.id).then(r => alive && setReadiness(r), e => alive && setError(e.message))
    return () => { alive = false }
  }, [p])

  if (error) return <div className="alert alert--error">{error}</div>
  if (!readiness) return <span className="admin__muted">Revisando horarios y precios…</span>

  const { pending, unpriced } = readiness
  const windowOpen = isFuture(p.change_closes_at)
  const hasDate = isFuture(p.payment_closes_at)
  const ready = !windowOpen && pending.length === 0 && unpriced.length === 0 && hasDate
  return (
    <>
      <DateField key={p.payment_closes_at} p={p} field="payment_closes_at" busy={busy} run={run} />
      <ul className="stage-checks">
        <li className={windowOpen ? 'is-pending' : 'is-ok'}>
          {windowOpen
            ? `El plazo para cambiar de curso sigue abierto hasta el ${shortDate(p.change_closes_at)}`
            : 'El plazo para cambiar de curso ya cerró'}
        </li>
        {pending.length === 0
          ? <li className="is-ok">Todos los cursos tienen su horario definitivo</li>
          : pending.map(t => (
            <li key={t.teacher_name ?? ''} className="is-pending">
              Falta el horario de {t.courses} ({t.teacher_name ? prettyPersonName(t.teacher_name) : 'sin docente'}{t.has_draft ? ', está en borrador' : ''}). Lo comparte la secretaría
            </li>
          ))}
        {unpriced.length === 0
          ? <li className="is-ok">Todos los cursos tienen precio</li>
          : unpriced.map(name => (
            <li key={name} className="is-pending">Falta el precio de {prettyCourseName(name)}: complétalo en «Verano: demanda»</li>
          ))}
        <li className={hasDate ? 'is-ok' : 'is-pending'}>{hasDate ? 'La fecha de cierre está puesta' : 'Falta la fecha de cierre de la confirmación final'}</li>
      </ul>
      {windowOpen && (
        <ConfirmButton variant="ghost" label="Cerrar el plazo para cambiar ahora" yes="Sí, cerrar el plazo" disabled={busy}
          ask="Los alumnos que no respondieron se quedan sin el curso que no se abrió."
          onConfirm={() => run(() => updatePeriod(p.id, { change_closes_at: new Date().toISOString() }))} />
      )}
      <ConfirmButton label="Abrir la confirmación final" disabled={busy || !ready}
        yes={isShortNotice(p.payment_closes_at) ? `Abrir con solo ${timeLeft(p.payment_closes_at)}` : 'Sí, abrir'}
        ask={`Los alumnos podrán responder hasta el ${shortDate(p.payment_closes_at)}. Se les avisará. Desde aquí ya no se cambian los cursos, los horarios ni el costo de la hora.`}
        onConfirm={() => run(() => setPeriodState(p.id, 'confirmacion_pago'))} />
    </>
  )
}

/* Sondeo 2 cerrado: si todos los cursos elegidos se abren, directo a la confirmación final; si no, el plazo para cambiar */
function AfterRound2({ p, stage, busy, run }) {
  const [result, setResult] = useState(null)
  const [unpricedIds, setUnpricedIds] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    getPublishReadiness(p.id).then(r => alive && setUnpricedIds(r.unpricedIds), e => alive && setError(e.message))
    return () => { alive = false }
  }, [p])

  const hasDate = isFuture(p.payment_closes_at)
  const unpriced = (result?.opens ?? []).filter(c => unpricedIds?.includes(c.course_id))
  return (
    <>
      <FinalDecision period={p} onResult={setResult} />
      {error && <div className="alert alert--error">{error}</div>}
      {result?.direct ? (
        <>
          <DateField key={p.payment_closes_at} p={p} field="payment_closes_at" busy={busy} run={run} />
          <ul className="stage-checks">
            {unpricedIds && (unpriced.length === 0
              ? <li className="is-ok">Todos los cursos tienen precio</li>
              : unpriced.map(c => <li key={c.course_id} className="is-pending">Falta el precio de {c.course_name}: complétalo en «Verano: demanda»</li>))}
            <li className={hasDate ? 'is-ok' : 'is-pending'}>{hasDate ? 'La fecha de cierre está puesta' : 'Falta la fecha de cierre de la confirmación final'}</li>
          </ul>
          <ConfirmButton label="Abrir la confirmación final" disabled={busy || !unpricedIds || unpriced.length > 0 || !hasDate}
            yes={isShortNotice(p.payment_closes_at) ? `Abrir con solo ${timeLeft(p.payment_closes_at)}` : 'Sí, abrir'}
            ask={`Se salta el plazo para cambiar de curso. Los alumnos podrán responder hasta el ${shortDate(p.payment_closes_at)} y recibirán un solo aviso. Desde aquí ya no se cambian los cursos, los horarios ni el costo de la hora.`}
            onConfirm={() => run(() => openPaymentDirect(p.id))} />
        </>
      ) : result && (
        <>
          {result.needsChange && result.opens.length > 0 && <DateField key={p.change_closes_at} p={p} field="change_closes_at" busy={busy} run={run} />}
          <ConfirmButton label={result.ready && result.opens.length === 0 ? 'Continuar sin abrir cursos' : result.needsChange ? stage.next : 'Continuar'}
            disabled={busy || !result.ready} onConfirm={() => run(() => setPeriodState(p.id, 'cursos_confirmados'))} ask={stage.ask} />
        </>
      )}
    </>
  )
}

/* Confirmación final abierta: esperar o cerrarla. Cerrada: publicar, que es definitivo y guarda una copia */
function Publish({ p, busy, run }) {
  const [note, setNote] = useState('')
  const [openCount, setOpenCount] = useState(null)
  useEffect(() => {
    if (p.payment_closed_at) getPublishReadiness(p.id).then(r => setOpenCount(r.openCount), () => {})
  }, [p.id, p.payment_closed_at])
  if (!p.payment_closed_at) {
    return (
      <>
        <p className="admin__muted">Podrás publicar el horario guía cuando cierre la confirmación final.</p>
        <ConfirmButton variant="ghost" label="Cerrar la confirmación ahora" yes="Sí, cerrar" disabled={busy}
          ask="Los alumnos que no están confirmados o no llenaron sus datos salen de la lista (los de un curso con carta se quedan), los cursos que queden bajo su mínimo se cierran (salvo los que tienen carta) y el precio queda fijo. Se avisará a los alumnos. No se deshace."
          onConfirm={() => run(() => closePayment(p.id))} />
      </>
    )
  }
  return (
    <>
      <ul className="stage-checks">
        <li className="is-ok">La confirmación final cerró el {shortDate(p.payment_closed_at)}: la lista y los precios son definitivos</li>
        {openCount === 0 && <li className="is-pending">Ningún curso llegó a su mínimo: no hay horario guía que publicar</li>}
      </ul>
      <ConfirmButton label="Publicar el horario guía" disabled={busy || !openCount} yes="Sí, publicar"
        ask="Es definitivo: después ya no habrá cambios ni podrás volver a una etapa anterior. Se avisará a los alumnos."
        onConfirm={() => run(() => publishSchedule(p.id, note.trim() || null))}>
        <input className="form-input" aria-label="Nota para ti" placeholder="Nota para ti (opcional)" value={note} onChange={e => setNote(e.target.value)} />
      </ConfirmButton>
    </>
  )
}

/* Panel del verano activo: en qué etapa está, el siguiente paso y solo lo que sirve ahora */
export default function SummerPeriod({ p, busy, run }) {
  const [history, setHistory] = useState([])
  const [versions, setVersions] = useState([])
  const [backTo, setBackTo] = useState('')
  const [gaps, setGaps] = useState(null)
  const [gapsError, setGapsError] = useState(null)

  const index = stageIndex(p.state)
  const stage = SUMMER_STAGES[index]
  const next = SUMMER_STAGES[index + 1]
  const published = isSummerFinal(p.state)

  useEffect(() => {
    let alive = true
    getPeriodHistory(p.id).then(h => alive && setHistory(h), () => {})   // solo alimenta el resumen
    if (published) listScheduleVersions(p.id).then(v => alive && setVersions(v), () => {})
    return () => { alive = false }
  }, [p, published])

  const inRound2 = p.state === 'confirmacion_final'
  useEffect(() => {
    if (!inRound2) return
    let alive = true
    setGapsError(null)
    getScheduleGaps(p.id).then(g => alive && setGaps(g), e => alive && setGapsError(e.message))
    return () => { alive = false }
  }, [p, inRound2])

  // Última vez que entró a una etapa y cuándo salió de ella
  const span = state => {
    const i = history.findLastIndex(h => h.to_state === state)
    return i < 0 ? null : { from: history[i].created_at, to: history[i + 1]?.created_at }
  }
  const field = p.payment_closed_at ? null : DATE_OF[p.state]   // cerrada la confirmación, su fecha ya no se mueve
  const early = ['sondeo_abierto', 'confirmacion_final'].includes(p.state) && isFuture(p[field])
  const isDecision = p.state === 'sondeo_2_cerrado'
  const back = SUMMER_STAGES.slice(0, index).reverse()
  const goingBack = back.find(s => s.state === backTo)
  const reopens = ['sondeo_abierto', 'confirmacion_final'].includes(backTo)
  const go = state => run(() => setPeriodState(p.id, state))

  return (
    <div className="stage">
      <div className="stage__now">
        <span className="admin__muted">Etapa {index + 1} de {SUMMER_STAGES.length}</span>
        <h3>{stage.name}</h3>
        <p>{stage.help}</p>
        {published && versions.length > 0 && (
          <p className="admin__muted">Se guardó una copia del horario al publicarlo, el {shortDate(versions[0].published_at)}.</p>
        )}
      </div>

      {inRound2 && (
        <section className="stage__gaps">
          <h4>Horarios antes del cierre</h4>
          {gapsError ? <div className="alert alert--error">{gapsError}</div> : <ScheduleGaps gaps={gaps} />}
        </section>
      )}

      {next && (
        <section className="stage__next">
          <h4>Siguiente paso</h4>
          {isDecision ? <AfterRound2 p={p} stage={stage} busy={busy} run={run} />
            : p.state === 'cursos_confirmados' ? <OpenPayment p={p} busy={busy} run={run} />
            : p.state === 'confirmacion_pago' ? <Publish p={p} busy={busy} run={run} />
            : (
              <ConfirmButton label={stage.next} disabled={busy} onConfirm={() => go(next.state)}
                yes={inRound2 && gaps?.missingCount > 0 ? 'Cerrar de todos modos' : undefined}
                ask={`${early ? `Está programado para cerrar el ${shortDate(p[field])}. Si sigues, termina antes. ` : ''}${stage.ask}`}>
                {inRound2 && <CloseWarnings gaps={gaps} noChangeDate={!isFuture(p.change_closes_at)} />}
              </ConfirmButton>
            )}
        </section>
      )}

      {((field && !isDecision) || published) && (
        <section>
          <h4>Datos de esta etapa</h4>
          <div className="stage__fields">
            {field && !isDecision && <DateField key={p[field]} p={p} field={field} busy={busy} run={run} />}
            {['cursos_en_evaluacion', 'confirmacion_final'].includes(p.state)
              && <DateField key={`change-${p.change_closes_at}-${p.confirmation_closes_at}`} p={p} field="change_closes_at" busy={busy} run={run} />}
            {['configuracion', 'sondeo_abierto'].includes(p.state) && <AdvanceField p={p} busy={busy} run={run} />}
            {published && <EnrollmentField p={p} busy={busy} run={run} />}
          </div>
        </section>
      )}

      {index > 0 && (
        <details>
          <summary>Lo que ya pasó</summary>
          <ul className="stage__past">
            {SUMMER_STAGES.slice(0, index).map(s => {
              const t = span(s.state)
              return (
                <li key={s.state}>
                  <strong>{s.name}</strong>
                  <span className="admin__muted">{t ? `${shortDate(t.from)}${t.to ? ` a ${shortDate(t.to)}` : ''}` : 'Se saltó esta etapa'}</span>
                </li>
              )
            })}
            {index > stageIndex('cursos_confirmados') && p.change_closes_at && (
              <li><strong>Cierre del plazo para cambiar</strong><span className="admin__muted">hasta el {shortDate(p.change_closes_at)}</span></li>
            )}
            {index > stageIndex('sondeo_abierto') && (
              <li><strong>Adelantar cursos</strong><span className="admin__muted">{p.allow_advance ? 'Habilitado' : 'Deshabilitado'}</span></li>
            )}
          </ul>
        </details>
      )}

      {index > 0 && !published && !p.payment_closed_at && (
        <details>
          <summary>Más opciones</summary>
          <div className="stage__more">
            <div className="form-row">
              <label className="form-label" htmlFor="stage-back">Volver a una etapa anterior</label>
              <select id="stage-back" className="form-select" value={backTo} disabled={busy} onChange={e => setBackTo(e.target.value)}>
                <option value="">Elige la etapa…</option>
                {back.map(s => <option key={s.state} value={s.state}>{s.name}</option>)}
              </select>
              {goingBack && reopens && <DateField key={backTo} p={p} field={DATE_OF[backTo]} busy={busy} run={run} />}
              {goingBack && (
                <ConfirmButton key={`ask-${backTo}`} variant="ghost" label={`Volver a «${goingBack.name}»`} yes="Sí, volver" disabled={busy}
                  ask={`Los avisos ya enviados no se retiran y los cursos que no se abrieron siguen sin abrirse.${reopens ? ' Se avisará a los alumnos que el sondeo está abierto otra vez.' : ''}`}
                  onConfirm={() => go(backTo)} />
              )}
            </div>
          </div>
        </details>
      )}
    </div>
  )
}
