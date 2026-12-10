import { useEffect, useState } from 'react'
import { getActiveSummerPeriod, getDemand } from '../../services/summer.service'
import { upsertSummerCourse } from '../../services/admin.service'
import { supabase } from '../../services/supabase'
import Card from '../../components/Card'
import Button from '../../components/Button'
import Spinner from '../../components/Spinner'
import EmptyState from '../../components/EmptyState'
import './admin.css'

const STATUS_LABEL = { en_sondeo: 'En sondeo', confirmado: 'Se abre', descartado: 'No se abre' }

function Row({ r, periodId, onDone }) {
  const [min, setMin] = useState(r.min_interested)
  const [cap, setCap] = useState(r.section_capacity)
  const [sections, setSections] = useState(r.projected_sections || 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function save(fields) {
    setBusy(true); setError(null)
    try { await upsertSummerCourse(periodId, r.course_id, fields); await onDone() }
    catch (e) { setError(e.message) } finally { setBusy(false) }
  }

  return (
    <tr>
      <td><strong>{r.code}</strong><div className="admin__muted">{r.name}</div></td>
      <td style={{ textAlign: 'right', fontSize: 18, fontWeight: 700 }}>{r.interested_count}</td>
      <td>
        <input className="form-input" type="number" min="1" style={{ width: 70 }} value={min}
          onChange={e => setMin(Number(e.target.value))} disabled={busy} />
      </td>
      <td>
        <input className="form-input" type="number" min="1" style={{ width: 70 }} value={cap}
          onChange={e => setCap(Number(e.target.value))} disabled={busy} />
      </td>
      <td>
        {r.demand_status === 'insuficiente' ? 'Falta demanda' : 'Mínimo alcanzado'}
        <div className="admin__muted">{STATUS_LABEL[r.course_status] ?? 'En sondeo'}</div>
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        <Button size="sm" variant="ghost" disabled={busy}
          onClick={() => save({ min_interested: min, section_capacity: cap })}>Guardar</Button>{' '}
        <input className="form-input" type="number" min="1" title="Secciones a abrir" style={{ width: 56 }}
          value={sections} onChange={e => setSections(Number(e.target.value))} disabled={busy} />{' '}
        <Button size="sm" variant="primary" disabled={busy}
          onClick={() => save({ status: 'confirmado', sections_opened: sections, min_interested: min, section_capacity: cap })}>Abrir</Button>{' '}
        <Button size="sm" variant="ghost" disabled={busy}
          onClick={() => save({ status: 'descartado', sections_opened: null })}>Descartar</Button>
        {error && <div className="alert alert--error">{error}</div>}
      </td>
    </tr>
  )
}

export default function AdminSummer() {
  const [period, setPeriod] = useState(null)
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState(null)

  async function load(p = period) {
    if (!p) return
    setRows(await getDemand(p.id))
  }

  useEffect(() => {
    let channel
    ;(async () => {
      try {
        const p = await getActiveSummerPeriod()
        setPeriod(p)
        if (p) {
          await load(p)
          channel = supabase.channel(`admin-demand-${p.id}`)
            .on('postgres_changes',
              { event: '*', schema: 'public', table: 'summer_demand_counts', filter: `period_id=eq.${p.id}` },
              () => load(p))
            .subscribe()
        }
      } catch (e) { setError(e.message) } finally { setBusy(false) }
    })()
    return () => { if (channel) supabase.removeChannel(channel) }
  }, [])

  if (busy) return <Spinner label="Cargando demanda…" />
  if (!period) return <EmptyState icon="☀️" title="No hay un periodo de verano activo" description="Créalo y actívalo en «Periodos y publicación»." />

  return (
    <div className="admin">
      <Card title={`Demanda del sondeo · ${period.name}`}>
        <p className="admin__muted">
          El mínimo y el tope por sección se pueden cambiar por curso. Cuando decidas, marca qué cursos
          se abren; luego pasa el periodo a «Cursos confirmados».
        </p>
        {error && <div className="alert alert--error">{error}</div>}
        {rows.length === 0 ? (
          <EmptyState icon="📊" title="Todavía nadie respondió el sondeo" />
        ) : (
          <div className="admin__table">
            <table className="tbl">
              <thead>
                <tr><th>Curso</th><th>Interesados</th><th>Mínimo</th><th>Tope/sección</th><th>Situación</th><th>Decisión</th></tr>
              </thead>
              <tbody>
                {rows.map(r => <Row key={r.course_id} r={r} periodId={period.id} onDone={() => load()} />)}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
