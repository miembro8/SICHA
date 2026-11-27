import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { createDraft } from '../../services/teacher.service'
import Button from '../../components/Button'

export default function CreateProposalCTA({ period, offering, sectionsSelected }) {
  const [importRef, setImportRef] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const nav = useNavigate()

  async function go() {
    setBusy(true); setError(null)
    try {
      const id = await createDraft({
        periodId: period.id,
        sectionIds: sectionsSelected,
        importFromReference: importRef
      })
      nav(`/docente/horario?id=${id}`)
    } catch (e) { setError(e.message); setBusy(false) }
  }

  return (
    <div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginBottom: 8 }}>
        <input type="checkbox" checked={importRef} onChange={e => setImportRef(e.target.checked)} />
        Importar desde mi horario anterior
      </label>
      {error && <div className="alert alert--error">{error}</div>}
      <Button variant="primary" onClick={go} disabled={busy || sectionsSelected.length === 0}>
        {busy ? 'Creando…' : 'Crear propuesta'}
      </Button>
    </div>
  )
}
