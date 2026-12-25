-- Verano: publicado el horario guía, es definitivo. No se vuelve a una etapa anterior, no se publica otra vez,
-- no se devuelve ni se cambia un horario y no se abre ni descarta un curso. Los avisos de cambios van por WhatsApp.
-- El ciclo regular no cambia.

create function public.summer_is_final(p_period_id uuid) returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from public.academic_periods
                  where id = p_period_id and type = 'verano' and state::text in ('horario_publicado', 'cerrado'))
$$;
revoke all on function public.summer_is_final(uuid) from public, anon;
grant execute on function public.summer_is_final(uuid) to authenticated, service_role;

-- 1. Etapa: de «Horario guía publicado» solo se pasa a «Ciclo de verano cerrado»
create function public.summer_final_state_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  raise exception 'El horario guía ya se publicó y es definitivo: no se puede volver a una etapa anterior';
end $$;
revoke all on function public.summer_final_state_guard() from public, anon, authenticated;
create trigger academic_periods_summer_final_guard
  before update of state on public.academic_periods
  for each row
  when (old.type = 'verano' and old.state is distinct from new.state
        and (old.state = 'cerrado' or (old.state = 'horario_publicado' and new.state <> 'cerrado')))
  execute function public.summer_final_state_guard();

-- 2. Horarios de los docentes: ni devolver, ni compartir, ni enviar
create function public.summer_final_proposal_guard() returns trigger
language plpgsql set search_path to ''
as $$
begin
  if public.summer_is_final(new.period_id) then
    raise exception 'El horario guía ya se publicó y es definitivo: ya no se puede cambiar ni devolver un horario';
  end if;
  return new;
end $$;
revoke all on function public.summer_final_proposal_guard() from public, anon, authenticated;
create trigger schedule_proposals_summer_final_guard
  before update of status, shared_at on public.schedule_proposals
  for each row execute function public.summer_final_proposal_guard();

-- 3. Cursos y publicación
do $do$
declare def text; nuevo text; r record;
begin
  for r in select * from (values
    ('public.open_summer_course',
     $a$'Este periodo no es de verano'; end if;$a$,
     $b$'Este periodo no es de verano'; end if;
  if public.summer_is_final(p_period_id) then raise exception 'El horario guía ya se publicó y es definitivo: ya no se abren ni cambian cursos'; end if;$b$),
    ('public.decide_summer_course',
     $a$'Este periodo no es de verano'; end if;$a$,
     $b$'Este periodo no es de verano'; end if;
  if public.summer_is_final(p_period_id) then raise exception 'El horario guía ya se publicó y es definitivo: ya no se abren ni cambian cursos'; end if;$b$),
    ('public.publish_schedule',
     $a$    if per.state::text not in ('cursos_confirmados', 'horario_publicado') then$a$,
     $b$    if per.state::text in ('horario_publicado', 'cerrado') then
      raise exception 'El horario guía ya se publicó y es definitivo';
    end if;
    if per.state::text <> 'cursos_confirmados' then$b$),
    ('public.publish_schedule',
     $a$    if per.state::text = 'cursos_confirmados' and per.change_closes_at > now() then$a$,
     $b$    if per.change_closes_at > now() then$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(r.f::regproc);
    nuevo := replace(def, r.antes, r.despues);
    if nuevo = def then raise exception '% cambió: revisar el reemplazo', r.f; end if;
    execute nuevo;
  end loop;
end $do$;
