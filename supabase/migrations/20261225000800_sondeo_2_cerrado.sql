-- SICHA · Etapa «Sondeo 2 cerrado» (Helfer, 25 dic). Va sola: un valor nuevo de enum no se puede usar en la misma transacción.
alter type public.period_state add value if not exists 'sondeo_2_cerrado' after 'confirmacion_final';
