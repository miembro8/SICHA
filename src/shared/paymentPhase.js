/* Pasos de la confirmación final del verano:
   decidir (el alumno confirma o descarta) → preparar (el admin da acceso al formulario) → formulario → cerrada.
   `payment_closes_at` es la fecha límite del paso en curso: el de decidir se cierra solo; el formulario lo cierra el administrador. */
export const paymentPhase = p =>
  p.payment_closed_at ? 'cerrada' : p.payment_form_opened_at ? 'formulario' : p.payment_decisions_closed_at ? 'preparar' : 'decidir'

export const isPast = iso => Boolean(iso) && new Date(iso) <= new Date()

/* Etapas del formulario: enviar y corregir tienen fecha; firmas empieza cuando el administrador cierra las correcciones */
export const formStage = p =>
  p.payment_corrections_closed_at ? 'firmas' : p.payment_closes_at && !isPast(p.payment_closes_at) ? 'enviar' : 'corregir'
