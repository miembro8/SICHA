import { useEffect, useState } from 'react'
import { confirmMyData, getMyData, getSchools, reportMyData } from '../../../services/myData.service'
import Card from '../../../components/Card'
import Button from '../../../components/Button'
import Spinner from '../../../components/Spinner'
import LoadError from '../../../components/LoadError'
import { prettyPersonName } from '../../../shared/personName'
import { schoolName } from '../../../shared/schoolName'
import { CONTACT_EMAIL } from '../../../config/contact'
import './my-data.css'

const FIELDS = [['first_names', 'Nombres'], ['paternal_surname', 'Apellido paterno'], ['maternal_surname', 'Apellido materno']]

// SICHA guarda los nombres en mayúsculas: «Del Piero» y «del Piero» son el mismo dato
const asSaved = t => String(t ?? '').trim().replace(/\s+/g, ' ').toUpperCase()

const fmt = iso => new Date(iso).toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' })

/* Lo que SICHA sabe del alumno y saldrá en su orden de pago. No lo edita él: avisa y el administrador lo corrige. */
export default function MyDataPage() {
  const [data, setData] = useState(null)
  const [schools, setSchools] = useState([])
  const [form, setForm] = useState(null)          // el aviso que está escribiendo
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [loadError, setLoadError] = useState(null)

  async function load() {
    setLoadError(null)
    try {
      const [mine, list] = await Promise.all([getMyData(), getSchools()])
      if (!mine) throw new Error('No encontramos tus datos.')
      setData(mine); setSchools(list)
    } catch (e) { setLoadError(e.message) }
  }
  useEffect(() => { load() }, [])

  if (loadError) return <LoadError message={loadError} onRetry={load} />
  if (!data) return <Spinner label="Cargando tus datos…" />

  const schoolOf = id => schoolName(schools.find(s => s.id === id)?.name) || 'Sin escuela'
  async function run(action) {
    setSaving(true); setError(null)
    try { await action(); setForm(null); await load() } catch (e) { setError(e.message) } finally { setSaving(false) }
  }
  const change = (key, value) => setForm(f => ({ ...f, [key]: value }))
  const isSame = form && FIELDS.every(([k]) => asSaved(form[k]) === asSaved(data.names[k])) && form.school_id === data.school_id && !form.note.trim()

  return (
    <div className="my-data">
      <Card title="Mis datos">
        {!form ? (
          <>
            <dl className="my-data__list">
              {FIELDS.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{prettyPersonName(data.names[key]) || '—'}</dd></div>)}
              <div><dt>Código UNI</dt><dd>{data.code}</dd></div>
              <div><dt>Escuela</dt><dd>{schoolOf(data.school_id)}</dd></div>
            </dl>
            {data.report ? (
              <div className="alert alert--warning">
                <span><strong>Ya avisaste que hay un error.</strong> El tercio estudiantil lo está revisando. Lo que indicaste:{' '}
                  {FIELDS.map(([key]) => prettyPersonName(data.report[key])).filter(Boolean).join(' ')}, {schoolOf(data.report.school_id)}.{data.report.note && ` «${data.report.note}»`}</span>
              </div>
            ) : data.checked_at ? <p><strong>✓ Ya revisaste tus datos.</strong></p>
              : !data.is_closed && <p>Revisa tus datos: esta información será útil más adelante. ¿Están bien?</p>}
            <p className="u-muted">
              {data.is_closed ? <>El plazo para avisar errores cerró el {fmt(data.closes_at)}. Si algo está mal, escribe a <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</>
                : data.closes_at ? <>Puedes avisar un error hasta el <strong>{fmt(data.closes_at)}</strong>.</>
                : 'Si algo está mal, avísanos cuanto antes para corregirlo a tiempo.'}
            </p>
            {!data.is_closed && <div className="my-data__actions">
              {!data.checked_at && !data.report && <Button disabled={saving} onClick={() => run(() => confirmMyData(data.names))}>Sí, están bien</Button>}
              <Button variant="ghost" disabled={saving} onClick={() => {
                const from = data.report ?? { ...data.names, school_id: data.school_id }
                setForm({ ...Object.fromEntries(FIELDS.map(([k]) => [k, prettyPersonName(from[k])])), school_id: from.school_id ?? '', note: data.report?.note ?? '' })
              }}>{data.report ? 'Cambiar mi aviso' : 'Hay un error'}</Button>
            </div>}
          </>
        ) : (
          <form onSubmit={e => {
            e.preventDefault()
            run(() => reportMyData({ names: form, schoolId: form.school_id || null, note: form.note }))
          }}>
            <p style={{ marginTop: 0 }}>Corrige lo que está mal, tal como figura en tu DNI.</p>
            {FIELDS.map(([key, label]) => (
              <div key={key} className="form-row">
                <label className="form-label" htmlFor={key}>{label}</label>
                <input id={key} className="form-input" maxLength={60} required={key !== 'maternal_surname'} disabled={saving}
                  value={form[key]} onChange={e => change(key, e.target.value)} />
              </div>
            ))}
            <div className="form-row">
              <label className="form-label" htmlFor="school">Escuela</label>
              <select id="school" className="form-select" required value={form.school_id} disabled={saving} onChange={e => change('school_id', e.target.value)}>
                {!form.school_id && <option value="">Elige tu escuela</option>}
                {schools.map(s => <option key={s.id} value={s.id}>{schoolName(s.name)}</option>)}
              </select>
            </div>
            <div className="form-row">
              <label className="form-label" htmlFor="note">¿Algo más? (opcional)</label>
              <input id="note" className="form-input" maxLength={300} placeholder="Por ejemplo, si tu código está mal" value={form.note} disabled={saving} onChange={e => change('note', e.target.value)} />
            </div>
            {isSame && <p className="u-muted">Todavía no hay nada que corregir: es lo mismo que SICHA ya tiene. Las mayúsculas y minúsculas no cambian el dato.</p>}
            <div className="my-data__actions">
              <Button type="submit" disabled={saving || isSame}>{saving ? 'Enviando…' : 'Enviar aviso'}</Button>
              <Button type="button" variant="ghost" disabled={saving} onClick={() => { setForm(null); setError(null) }}>Cancelar</Button>
            </div>
          </form>
        )}
        {error && <div className="alert alert--error" role="alert">{error}</div>}
      </Card>
    </div>
  )
}
