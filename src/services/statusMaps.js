// Traduce los estados de la base nueva a los nombres que usa la interfaz.
export const PROPOSAL_STATUS = {
  borrador:           'draft',
  pendiente_jefe:     'pending_dept_head',
  pendiente_director: 'pending_director',
  pendiente_decano:   'pending_dean',
  aprobada:           'approved',
  rechazada:          'rejected'
}

export const LOG_ACTION = {
  enviar:   'submit',
  aprobar:  'approve',
  rechazar: 'reject',
  devolver: 'return'
}
