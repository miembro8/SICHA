import { useEffect, useState } from 'react'
import { supabase } from '../../../services/supabase'
import { useAuth } from '../../../hooks/useAuth'
import Card from '../../../components/Card'
import EmptyState from '../../../components/EmptyState'
import Spinner from '../../../components/Spinner'
import './merit.css'

export default function Merit() {
  const { profile } = useAuth()
  const [data, setData]     = useState(null)
  const [error, setError]   = useState(null)
  const [busy, setBusy]     = useState(true)

  useEffect(() => {
    if (!profile?.code) {
      setBusy(false)
      return
    }

    let mounted = true

    ;(async () => {
      try {
        const [creditsRes, schoolRes, positionRes] = await Promise.all([
          // 1. Créditos y orden de mérito del estudiante
          supabase
            .from('student_credit_totals')
            .select('total_credits_approved, last_period_code, orden_merito, school_id')
            .eq('student_code', profile.code)
            .maybeSingle(),

          // 2. Nombre de la escuela
          profile.school_id
            ? supabase
                .from('schools')
                .select('code, name')
                .eq('id', profile.school_id)
                .maybeSingle()
            : Promise.resolve({ data: null }),

          // 3. Cuántos estudiantes hay en su escuela (para saber el total)
          profile.school_id
            ? supabase
                .from('student_credit_totals')
                .select('*', { count: 'exact', head: true })
                .eq('school_id', profile.school_id)
            : Promise.resolve({ count: 0 })
        ])

        if (!mounted) return

        setData({
          credits:       creditsRes.data,
          school:        schoolRes.data,
          totalStudents: positionRes.count ?? 0
        })
      } catch (e) {
        if (mounted) setError(e.message)
      } finally {
        if (mounted) setBusy(false)
      }
    })()

    return () => { mounted = false }
  }, [profile?.code, profile?.school_id])

  if (busy) return <Spinner label="Cargando información académica…" />

  if (error) {
    return (
      <Card title="Orden de mérito">
        <EmptyState icon="⚠️" title="Error al cargar" description={error} />
      </Card>
    )
  }

  if (!data?.credits) {
    return (
      <Card title="Orden de mérito">
        <EmptyState
          icon="📋"
          title="Aún no tienes datos registrados"
          description={
            `El código ${profile?.code ?? 'de tu perfil'} no aparece en el padrón de secretaría. ` +
            'Contacta con la oficina académica si crees que es un error.'
          }
        />
      </Card>
    )
  }

  const { credits, school, totalStudents } = data

  return (
    <div className="merit">
      <Card title="Orden de mérito">
        <div className="merit__hero">
          <div className="merit__position">
            <div className="merit__position-label">Posición</div>
            <div className="merit__position-value">
              {credits.orden_merito ?? '—'}
            </div>
            {totalStudents > 0 && (
              <div className="merit__position-total">
                de {totalStudents} estudiantes
              </div>
            )}
          </div>

          <div className="merit__details">
            <div className="merit__row">
              <span className="merit__row-label">Código universitario</span>
              <span className="merit__row-value">{profile.code}</span>
            </div>
            <div className="merit__row">
              <span className="merit__row-label">Nombre</span>
              <span className="merit__row-value">{profile.full_name}</span>
            </div>
            <div className="merit__row">
              <span className="merit__row-label">Escuela</span>
              <span className="merit__row-value">
                {school?.name ?? '—'}
                {school?.code && <span className="merit__badge">{school.code}</span>}
              </span>
            </div>
            <div className="merit__row">
              <span className="merit__row-label">Créditos acumulados</span>
              <span className="merit__row-value">
                {credits.total_credits_approved}
              </span>
            </div>
            <div className="merit__row">
              <span className="merit__row-label">Último ciclo registrado</span>
              <span className="merit__row-value">
                {credits.last_period_code ?? '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="merit__note">
          Los datos provienen del último cierre oficial de secretaría.
          Si notas algún error, contacta con la oficina académica de tu escuela.
        </div>
      </Card>
    </div>
  )
}
