import { useEffect, useState } from 'react'
import {
  setPeriodState, closeRound2, openPaymentDirect, publishSchedule, updatePeriod, getPublishReadiness, getScheduleGaps, getFinalPreview, getPeriodHistory, listScheduleVersions
} from '../../services/admin.service'
import { Link } from 'react-router-dom'
import Button from '../../components/Button'
import ConfirmButton from './ConfirmButton'
import DateField, { isFuture, isShortNotice, timeLeft } from './PeriodDateField'
import { prettyCourseName } from '../../shared/courseName'
import { prettyPersonName } from '../../shared/personName'
import { DurationPicker, ExtendWindow } from './ChangeWindow'
import FinalDecision from './FinalDecision'
import { DEFAULT_ENROLLMENT_URL } from '../student/summer/official/OfficialEnrollment'
import { SUMMER_STAGES, stageIndex, isSummerFinal } from './summerStages'
import { shortDate } from './localDate'
import { paymentPhase } from '../../shared/paymentPhase'

// Qué fecha sirve en cada etapa
const DATE_OF = {
  configuracion: 'survey_closes_at', sondeo_abierto: 'survey_closes_at',
  cursos_en_evaluacion: 'confirmation_closes_at', confirmacion_final: 'confirmation_closes_at',
  confirmacion_pago: 'payment_closes_at'
}

const DEFAULT_WINDOW = 120   // minutos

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
      {missingCount > 0 && <span className="admin__muted">Si pones una fecha anunciada, SICHA les avisa a ti y a la secretaría 1 día antes y 30 minutos antes si a un curso que se abre le falta docente, horario o precio.</span>}
    </>
  )
}

/* A quién le sirve el plazo y cuánto dura, contado desde este momento */
function ChangeDuration({ affected, minutes, setMinutes, disabled }) {
  return (
    <>
      <p>
        <strong>{affected.map(c => `${c.course_name} (${c.interested} de ${c.min_interested})`).join(', ')} no se {affected.length === 1 ? 'abre' : 'abren'}.</strong>
        {' '}Sus alumnos tendrán, desde este momento:
      </p>
      <DurationPicker minutes={minutes} onChange={setMinutes} disabled={disabled} />
    </>
  )
}

/* Cerrar el sondeo 2: solo con este botón, y solo si los cursos que se abren ya tienen docente, horario y precio */
function CloseRound2({ p, stage, early, busy, run, check, onCheck }) {
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [minutes, setMinutes] = useState(DEFAULT_WINDOW)

  useEffect(() => {
    let alive = true
    setError(null)
    getFinalPreview(p.id).then(r => alive && setRows(r), e => alive && setError(e.message))
    return () => { alive = false }
  }, [p, check])

  const again = <Button size="sm" variant="ghost" disabled={busy} onClick={onCheck}>Volver a revisar</Button>
  if (error) return <><div className="alert alert--error">{error}</div>{again}</>
  if (!rows) return <span className="admin__muted">Revisando qué cursos se abren…</span>

  const blocking = rows.filter(r => r.outcome === 'falta_resolver')
  if (blocking.length > 0) {
    return (
      <>
        <div className="alert alert--warning" style={{ display: 'block' }}>
          <strong>Todavía no puedes cerrar: {blocking.length === 1 ? 'a 1 curso' : `a ${blocking.length} cursos`} le{blocking.length === 1 ? '' : 's'} falta algo.</strong>
          <ul className="stage-gaps">
            {blocking.map(r => <li key={r.course_id}><strong>{r.course_name}</strong> ({r.interested} alumnos): falta {r.needs}</li>)}
          </ul>
          El docente y el precio los pones tú en «Verano: demanda»; el horario lo comparte la secretaría. Si no lo vas a abrir, descártalo ahí mismo. Un curso que no llega a su mínimo no bloquea.
        </div>
        <div className="admin__row"><Button variant="primary" disabled>{stage.next}</Button>{again}</div>
      </>
    )
  }

  const opens = rows.filter(r => r.outcome === 'se_abre')
  const affected = rows.filter(r => r.outcome === 'no_se_abre' && r.interested > 0)
  const needsChange = opens.length > 0 && affected.length > 0
  return (
    <>
      <ConfirmButton label={stage.next} disabled={busy || (needsChange && !minutes)}
        yes={needsChange ? 'Cerrar el sondeo 2 y empezar el plazo' : 'Sí, cerrar el sondeo 2'} ask={`${early}${stage.ask}`}
        onConfirm={() => run(() => closeRound2(p.id, needsChange ? minutes : null))}>
        {needsChange && <ChangeDuration affected={affected} minutes={minutes} setMinutes={setMinutes} disabled={busy} />}
        {opens.length > 0 && !needsChange && <p><strong>Todos los cursos elegidos se abren:</strong> no hace falta el plazo para cambiar y sigues con la confirmación final.</p>}
        {opens.length === 0 && <div className="alert alert--warning">No se abriría ningún curso.</div>}
      </ConfirmButton>
      <span className="admin__muted">Es la única forma de cerrarlo.</span>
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
        <li className={hasDate ? 'is-ok' : 'is-pending'}>{hasDate ? 'La fecha límite está puesta' : 'Falta hasta cuándo deciden los alumnos'}</li>
      </ul>
      {windowOpen && <ExtendWindow p={p} busy={busy} run={run} />}
      {windowOpen && (
        <ConfirmButton variant="ghost" label="Cerrar el plazo para cambiar ahora" yes="Sí, cerrar el plazo" disabled={busy}
          ask="Los alumnos que no respondieron se quedan sin el curso que no se abrió. El plazo no se abre otra vez."
          onConfirm={() => run(() => updatePeriod(p.id, { change_closes_at: new Date().toISOString() }))} />
      )}
      <ConfirmButton label="Abrir la confirmación final" disabled={busy || !ready}
        yes={isShortNotice(p.payment_closes_at) ? `Abrir con solo ${timeLeft(p.payment_closes_at)}` : 'Sí, abrir'}
        ask={`Los alumnos podrán confirmar o descartar hasta el ${shortDate(p.payment_closes_at)}. Se les avisará. A esa hora se cierra sola: sale quien no respondió y se cierran los cursos bajo su mínimo sin carta. Desde aquí ya no se cambian los cursos, los horarios ni el costo de la hora.`}
        onConfirm={() => run(() => setPeriodState(p.id, 'confirmacion_pago'))} />
    </>
  )
}

/* Sondeo 2 cerrado: si todos los cursos elegidos se abren, directo a la confirmación final; si no, el plazo para cambiar */
function AfterRound2({ p, stage, busy, run }) {
  const [result, setResult] = useState(null)
  const [unpricedIds, setUnpricedIds] = useState(null)
  const [minutes, setMinutes] = useState(DEFAULT_WINDOW)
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
            <li className={hasDate ? 'is-ok' : 'is-pending'}>{hasDate ? 'La fecha límite está puesta' : 'Falta hasta cuándo deciden los alumnos'}</li>
          </ul>
          <ConfirmButton label="Abrir la confirmación final" disabled={busy || !unpricedIds || unpriced.length > 0 || !hasDate}
            yes={isShortNotice(p.payment_closes_at) ? `Abrir con solo ${timeLeft(p.payment_closes_at)}` : 'Sí, abrir'}
            ask={`Se salta el plazo para cambiar de curso. Los alumnos podrán confirmar o descartar hasta el ${shortDate(p.payment_closes_at)} y recibirán un solo aviso. Desde aquí ya no se cambian los cursos, los horarios ni el costo de la hora.`}
            onConfirm={() => run(() => openPaymentDirect(p.id))} />
        </>
      ) : result && (
        <>
          {result.needsChange ? (
            <ConfirmButton label={stage.next} yes="Empezar el plazo" ask={stage.ask} disabled={busy || !result.ready || !minutes}
              onConfirm={() => run(() => closeRound2(p.id, minutes))}>
              <ChangeDuration affected={result.affected} minutes={minutes} setMinutes={setMinutes} disabled={busy} />
            </ConfirmButton>
          ) : (
            <ConfirmButton label={result.opens.length === 0 ? 'Continuar sin abrir cursos' : 'Continuar'} ask={stage.ask}
              disabled={busy || !result.ready} onConfirm={() => run(() => setPeriodState(p.id, 'cursos_confirmados'))} />
          )}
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
      <p className="admin__muted">
        {{ decidir: 'Los alumnos están confirmando o descartando sus cursos.', preparar: 'Ya cerraste las decisiones: falta dar acceso al formulario.', formulario: 'Los alumnos están enviando el formulario: falta aprobar firmas y cerrar.' }[paymentPhase(p)]}
        {' '}Sigue en <Link to="/admin/verano">Verano: demanda</Link>. Después podrás publicar el horario guía aquí.
      </p>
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
  const [check, setCheck] = useState(0)      // «Volver a revisar»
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
  }, [p, inRound2, check])

  // Última vez que entró a una etapa y cuándo salió de ella
  const span = state => {
    const i = history.findLastIndex(h => h.to_state === state)
    return i < 0 ? null : { from: history[i].created_at, to: history[i + 1]?.created_at }
  }
  const field = p.payment_closed_at || (p.state === 'confirmacion_pago' && paymentPhase(p) === 'preparar') ? null : DATE_OF[p.state]   // cerrada la confirmación, su fecha ya no se mueve
  const early = ['sondeo_abierto', 'confirmacion_final'].includes(p.state) && isFuture(p[field])
    ? `Anunciaste que cierra el ${shortDate(p[field])}. Si sigues, termina antes. ` : ''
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
            : inRound2 ? <CloseRound2 p={p} stage={stage} early={early} busy={busy} run={run} check={check} onCheck={() => setCheck(c => c + 1)} />
            : (
              <>
                <ConfirmButton label={stage.next} disabled={busy} onConfirm={() => go(next.state)} ask={`${early}${stage.ask}`} />
                {p.state === 'sondeo_abierto' && <span className="admin__muted">Es la única forma de cerrarlo.</span>}
              </>
            )}
        </section>
      )}

      {(field || published) && (
        <section>
          <h4>Datos de esta etapa</h4>
          <div className="stage__fields">
            {field && <DateField key={p[field]} p={p} field={field} busy={busy} run={run} />}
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
              if (!t && s.state === 'sondeo_2_cerrado') return null   // cerró y el plazo empezó a la vez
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
                  ask={`Los avisos ya enviados no se retiran y los cursos que no se abrieron siguen sin abrirse.${p.state === 'confirmacion_pago' ? ' Los que ya descartaron un curso siguen fuera, y al volver a abrir la confirmación final los demás tendrán que decidir otra vez.' : ''}${reopens ? ' Se avisará a los alumnos que el sondeo está abierto otra vez.' : ''}`}
                  onConfirm={() => go(backTo)} />
              )}
            </div>
          </div>
        </details>
      )}
    </div>
  )
}
