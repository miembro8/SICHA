-- Rol de la secretaría. Va aparte porque un valor nuevo no se puede usar en la misma transacción que lo crea.
alter type public.user_role add value if not exists 'secretary';
