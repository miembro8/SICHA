import { supabase } from './supabase'

/* Avisos del usuario (la base solo deja ver y marcar como leídos los propios). */
export async function getMyNotifications(userId, limit = 30) {
  const [list, unread] = await Promise.all([
    supabase.from('notifications')
      .select('id, title, body, link, read_at, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit),
    supabase.from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .is('read_at', null)
  ])
  if (list.error) throw list.error
  if (unread.error) throw unread.error
  return { items: list.data ?? [], unread: unread.count ?? 0 }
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
