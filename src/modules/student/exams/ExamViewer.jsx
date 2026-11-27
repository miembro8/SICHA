import { useEffect, useState } from 'react'
import { getExamSignedUrl } from '../../../services/exams.service'
import Spinner from '../../../components/Spinner'

const MIN_ZOOM = 0.5
const MAX_ZOOM = 3
const ZOOM_STEP = 0.25

export default function ExamViewer({ exam, onClose }) {
  const [url, setUrl]     = useState(null)
  const [busy, setBusy]   = useState(true)
  const [error, setError] = useState(null)
  const [zoom, setZoom]   = useState(1)

  const isImage = exam.mime_type?.startsWith('image/')
  const isPdf   = exam.mime_type === 'application/pdf'

  useEffect(() => {
    let mounted = true
    ;(async () => {
      setBusy(true); setError(null)
      try {
        const signed = await getExamSignedUrl(exam.file_path)
        if (mounted) setUrl(signed)
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setBusy(false)
      }
    })()
    return () => { mounted = false }
  }, [exam.file_path])

  function zoomIn()  { setZoom(z => Math.min(z + ZOOM_STEP, MAX_ZOOM)) }
  function zoomOut() { setZoom(z => Math.max(z - ZOOM_STEP, MIN_ZOOM)) }
  function zoomReset() { setZoom(1) }

  return (
    <div className="viewer">
      <div className="viewer__head">
        <div className="viewer__title">
          {exam.course_code} · {exam.exam_type_label} · {exam.period_code}
        </div>
        <div className="viewer__controls">
          {isImage && (
            <>
              <button className="viewer__btn" onClick={zoomOut}
                disabled={zoom <= MIN_ZOOM} title="Reducir">−</button>
              <span className="viewer__zoom-label">{Math.round(zoom * 100)}%</span>
              <button className="viewer__btn" onClick={zoomIn}
                disabled={zoom >= MAX_ZOOM} title="Ampliar">+</button>
              <button className="viewer__btn" onClick={zoomReset}
                title="Restablecer" style={{ fontSize: 12 }}>1:1</button>
            </>
          )}
          <button className="viewer__btn" onClick={onClose} title="Cerrar">×</button>
        </div>
      </div>

      <div className="viewer__stage">
        {busy && <Spinner label="Cargando archivo…" />}
        {error && (
          <div className="viewer__unsupported">
            No se pudo cargar el archivo: {error}
          </div>
        )}
        {!busy && !error && url && isImage && (
          <img
            className="viewer__image"
            src={url}
            alt={`${exam.course_code} - ${exam.exam_type_label}`}
            style={{ transform: `scale(${zoom})` }}
            onContextMenu={e => e.preventDefault()}
            draggable={false}
          />
        )}
        {!busy && !error && url && isPdf && (
          <iframe
            className="viewer__iframe"
            src={`${url}#toolbar=0&navpanes=0`}
            title={`${exam.course_code} - ${exam.exam_type_label}`}
          />
        )}
        {!busy && !error && url && !isImage && !isPdf && (
          <div className="viewer__unsupported">
            Este tipo de archivo no tiene visor integrado.
            {' '}
            <a href={url} target="_blank" rel="noreferrer">Abrir en nueva pestaña</a>
          </div>
        )}
      </div>
    </div>
  )
}
