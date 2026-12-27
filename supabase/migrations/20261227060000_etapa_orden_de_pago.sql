-- Va aparte porque Postgres no deja usar un valor nuevo en la misma transacción
alter type public.period_state add value if not exists 'confirmacion_pago' after 'cursos_confirmados';
