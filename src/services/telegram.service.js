import { supabase } from './supabase'

const call = async name => {
  const { data, error } = await supabase.rpc(name)
  if (error) throw error
  return data
}

/* conectado | silenciado | bloqueado | no */
export const getTelegramStatus = () => call('my_telegram_status')
/* Código de un solo uso para conectar mi Telegram; vence en 15 minutos */
export const getTelegramCode = () => call('telegram_link_code')
export const unlinkTelegram = () => call('telegram_unlink')
