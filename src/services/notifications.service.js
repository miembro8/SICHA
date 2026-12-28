import { supabase } from './supabase'

/* Avisos del usuario (la base solo deja ver y marcar como leídos los propios). */
export async function getMyNotifications(userId, limit = 30) {
  const { data, error } = await supabase.from('notifications')
    .select('id, title, body, link, read_at, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  const unread = data.filter(i => !i.read_at).length
  // Si todos caben en la lista, ya se sabe cuántos faltan leer: no hace falta otro pedido
  if (data.length < limit) return { items: data, unread }

  const total = await supabase.from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .is('read_at', null)
  if (total.error) throw total.error
  return { items: data, unread: total.count ?? unread }
}

/* Marca un aviso, o todos los pendientes si no se pasa `id`. */
export async function markNotificationsRead(userId, id) {
  let q = supabase.from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .is('read_at', null)
  if (id) q = q.eq('id', id)
  const { error } = await q
  if (error) throw error
}
