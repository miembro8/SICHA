-- El plazo para cambiar de curso termina solo, pero la confirmación final la abre el administrador: SICHA le avisa
-- 30 minutos antes si falta la fecha para confirmar o descartar (si el plazo es más corto, apenas empieza) y otra vez al terminar.

alter table public.academic_periods add column change_warned_for timestamptz, add column change_ended_for timestamptz;

create function public.summer_warn_change_window()
returns integer language plpgsql security definer set search_path = ''
as $$
declare v public.academic_periods; v_admins uuid[]; v_dated boolean; v_when text; n int := 0;
begin
  if public.maintenance_on() then return 0; end if;
  v_admins := array(select id from public.profiles where role = 'admin' and is_active);
  for v in
    select * from public.academic_periods
     where type = 'verano' and is_active and state::text = 'cursos_confirmados'
       and ((change_closes_at <= now() and change_ended_for is distinct from change_closes_at)
         or (change_closes_at > now() and change_closes_at <= now() + interval '30 minutes'
             and change_warned_for is distinct from change_closes_at
             and (payment_closes_at is null or payment_closes_at <= change_closes_at)))
     for update skip locked
  loop
    if v.change_closes_at > now() then
      v_when := to_char(v.change_closes_at at time zone 'America/Lima', 'DD/MM HH24:MI');
      perform public.notify(v_admins, 'propuesta', 'Falta la fecha para confirmar o descartar',
        'El plazo para cambiar de curso termina el ' || v_when
          || '. Pon desde ahora hasta cuándo confirman o descartan los alumnos: sin esa fecha no podrás abrir la confirmación final.',
        '/admin/periodos');
      update public.academic_periods set change_warned_for = change_closes_at where id = v.id;
    else
      v_dated := coalesce(v.payment_closes_at > now(), false);
      perform public.notify(v_admins, 'sondeo', 'Terminó el plazo para cambiar de curso',
        case when v_dated then 'La fecha para confirmar o descartar ya está puesta. Abre la confirmación final: no se abre sola y los alumnos están esperando.'
             else 'Falta poner hasta cuándo confirman o descartan los alumnos. Ponla y abre la confirmación final: mientras tanto, ellos quedan esperando.' end,
        '/admin/periodos');
      update public.academic_periods set change_ended_for = change_closes_at where id = v.id;
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.summer_warn_change_window() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('avisar-plazo-de-cambio', '* * * * *', 'select public.summer_warn_change_window()');
  end if;
end $$;
