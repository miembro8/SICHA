-- SICHA · Telegram avisa también los cambios de los cursos abiertos en verano (Helfer, 26 dic):
--   precio        el admin cambió el costo de la hora, las horas por semana o los grupos
--   docente       cambió el docente de un curso ya abierto
--   horario       la secretaría compartió o cambió un horario
--   precio_final  cerró la confirmación final: el precio ya no cambia
-- Los votos y retiros no avisan, aunque muevan el precio por alumno.
-- telegram_cursos guarda lo último que se avisó de cada curso. Los triggers solo anotan que algo pudo cambiar;
-- un minuto después se compara con lo de ahora: si volvió a quedar igual, no sale nada.

create table public.telegram_cursos (
  period_id uuid not null references public.academic_periods (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  total     numeric,   -- monto total del curso; por alumno se mueve con cada voto
  docentes  text,      -- uno por línea, en orden de grupo
  horario   text,
  primary key (period_id, course_id)
);
create index telegram_cursos_curso on public.telegram_cursos (course_id);
alter table public.telegram_cursos enable row level security;
revoke all on public.telegram_cursos from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_cursos to service_role;

alter table public.telegram_avisos add column cambios jsonb;   -- lo que dice el aviso, para guardarlo al enviarlo
alter table public.telegram_avisos drop constraint telegram_avisos_tipo_check;
alter table public.telegram_avisos add constraint telegram_avisos_tipo_check
  check (tipo in ('etapa', 'fecha', 'cursos', 'recordatorio', 'precio', 'docente', 'horario', 'precio_final'));

-- ---------- Cómo está ahora cada curso abierto ----------
-- El horario es el que ven los alumnos (misma regla que my_summer_plan)
create function public.telegram_cursos_ahora(p_period_id uuid)
returns table (course_id uuid, total numeric, docentes text, horario text)
language sql stable security definer set search_path = ''
as $$
  with abiertas as (
    select s.id, s.course_id, s.code, s.teacher_name,
           count(*) over (partition by s.course_id) > 1 as varios
      from public.sections s where s.period_id = p_period_id and s.is_open
  ), ultima as (
    select distinct on (p.teacher_name) p.id, p.status
      from public.schedule_proposals p
     where p.period_id = p_period_id and p.status <> 'rechazada'
       and (p.status <> 'borrador' or p.shared_at is not null)
     order by p.teacher_name, p.version desc
  ), bloques as (
    select a.id, ss.day_of_week, ss.start_time, ss.end_time
      from abiertas a join public.section_slots ss on ss.section_id = a.id
     where not exists (select 1 from ultima u join public.proposal_slots ps on ps.proposal_id = u.id
                        where ps.section_id = a.id and u.status <> 'aprobada')
       and public.summer_section_status(a.id) = 'publicado'
    union
    select a.id, ps.day_of_week, ps.start_time, ps.end_time
      from ultima u
      join public.proposal_slots ps on ps.proposal_id = u.id
      join abiertas a on a.id = ps.section_id
     where u.status <> 'aprobada'
  ), lineas as (
    select b.id, min(b.day_of_week) as dia, b.start_time,
           regexp_replace(string_agg((array['lunes','martes','miércoles','jueves','viernes','sábado','domingo'])[b.day_of_week],
                                     ', ' order by b.day_of_week), ', ([^,]+)$', ' y \1')
             || ', ' || to_char(b.start_time, 'FMHH24:MI') || ' a ' || to_char(b.end_time, 'FMHH24:MI') as txt
      from bloques b group by b.id, b.start_time, b.end_time
  )
  select scs.course_id,
         8 * scs.weekly_hours * ap.hour_cost * coalesce(scs.sections_opened, 1),
         (select string_agg(a.teacher_name, E'\n' order by a.code)
            from (select x.teacher_name, min(x.code) as code from abiertas x
                   where x.course_id = scs.course_id and x.teacher_name is not null group by 1) a),
         (select string_agg(case when a.varios then 'Grupo ' || (ascii(a.code) - 64) || ': ' else '' end
                            || upper(left(l.txt, 1)) || substr(l.txt, 2), E'\n' order by a.code, l.dia, l.start_time)
            from abiertas a join lineas l on l.id = a.id where a.course_id = scs.course_id)
    from public.summer_course_settings scs
    join public.academic_periods ap on ap.id = scs.period_id
   where scs.period_id = p_period_id and scs.status = 'confirmado'
$$;

-- ---------- Anotar que algo pudo cambiar ----------
create function public.telegram_anotar_cambio(p_period_id uuid, p_tipo text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.academic_periods ap
                   join public.summer_course_settings scs on scs.period_id = ap.id and scs.status = 'confirmado'
                  where ap.id = p_period_id and ap.type = 'verano' and ap.is_active) then return; end if;
  -- Un minuto desde el último cambio, y nunca antes de avisar que el curso se abrió
  perform public.telegram_anotar(p_period_id, p_tipo, greatest(interval '1 minute', (
    select enviar_desde - now() from public.telegram_avisos
     where period_id = p_period_id and tipo = 'cursos' and estado = 'pendiente')));
end $$;

create function public.telegram_costo_cambio() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.hour_cost is distinct from old.hour_cost then
    perform public.telegram_anotar_cambio(new.id, 'precio');
  end if;
  if old.payment_closed_at is null and new.payment_closed_at is not null and new.type = 'verano' and new.is_active then
    perform public.telegram_anotar(new.id, 'precio_final', interval '10 seconds');
  end if;
  return null;
end $$;
create trigger academic_periods_telegram_costo
  after update of hour_cost, payment_closed_at on public.academic_periods
  for each row execute function public.telegram_costo_cambio();

create function public.telegram_curso_cambio() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.status::text <> 'confirmado' then
    -- Si se vuelve a abrir, empieza de cero
    delete from public.telegram_cursos where period_id = new.period_id and course_id = new.course_id;
  elsif new.weekly_hours is not null and (tg_op = 'INSERT' or old.status is distinct from new.status
        or old.weekly_hours is distinct from new.weekly_hours or old.sections_opened is distinct from new.sections_opened) then
    perform public.telegram_anotar_cambio(new.period_id, 'precio');
  end if;
  return null;
end $$;
-- Va después de summer_course_settings_telegram (orden alfabético): así ya está anotado que el curso se abrió
create trigger summer_course_settings_telegram_cambio
  after insert or update of status, weekly_hours, sections_opened on public.summer_course_settings
  for each row execute function public.telegram_curso_cambio();

create function public.telegram_docente_cambio() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.teacher_name is distinct from old.teacher_name or new.is_open is distinct from old.is_open then
    perform public.telegram_anotar_cambio(new.period_id, 'docente');
  end if;
  return null;
end $$;
create trigger sections_telegram
  after insert or update of teacher_name, is_open on public.sections
  for each row execute function public.telegram_docente_cambio();

create function public.telegram_horario_cambio() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.shared_at is not null or new.status::text = 'aprobada' then
    perform public.telegram_anotar_cambio(new.period_id, 'horario');
  end if;
  return null;
end $$;
create trigger schedule_proposals_telegram
  after update of shared_at, status on public.schedule_proposals
  for each row when (old.shared_at is distinct from new.shared_at or old.status is distinct from new.status)
  execute function public.telegram_horario_cambio();

-- ---------- Qué cambió desde el último aviso ----------
create function public.telegram_ver_cambios(p_aviso_id bigint)
returns jsonb language plpgsql security invoker set search_path = ''
as $$
declare
  a         public.telegram_avisos;
  v_state   text;
  v_cambios jsonb;
begin
  select * into a from public.telegram_avisos where id = p_aviso_id and estado = 'pendiente' for update;
  if not found or a.tipo not in ('precio', 'docente', 'horario') then return '[]'; end if;
  select state::text into v_state from public.academic_periods where id = a.period_id;

  -- El primer docente ya viene con la apertura del curso. Antes del sondeo 1 los alumnos todavía no ven nada.
  insert into public.telegram_cursos as t (period_id, course_id, total, docentes, horario)
  select a.period_id, n.course_id, case when v_state = 'configuracion' then n.total end, n.docentes,
         case when v_state = 'configuracion' then n.horario end
    from public.telegram_cursos_ahora(a.period_id) n
  on conflict (period_id, course_id) do update
    set docentes = case when v_state = 'configuracion' then excluded.docentes else coalesce(t.docentes, excluded.docentes) end,
        total    = case when v_state = 'configuracion' then excluded.total else t.total end,
        horario  = case when v_state = 'configuracion' then excluded.horario else t.horario end;

  select coalesce(jsonb_agg(jsonb_build_object(
           'course_id', n.course_id, 'code', v.course_code, 'name', v.course_name, 'docentes', n.docentes,
           'antes', case a.tipo when 'precio' then to_jsonb(round(t.total / v.interested, 2))
                                when 'docente' then to_jsonb(t.docentes) else to_jsonb(t.horario) end,
           'ahora', case a.tipo when 'precio' then to_jsonb(v.price_per_student)
                                when 'docente' then to_jsonb(n.docentes) else to_jsonb(n.horario) end,
           'guardar', case a.tipo when 'precio' then to_jsonb(n.total)
                                  when 'docente' then to_jsonb(n.docentes) else to_jsonb(n.horario) end)
         order by v.course_name), '[]') into v_cambios
    from public.telegram_cursos_ahora(a.period_id) n
    join public.telegram_cursos t on t.period_id = a.period_id and t.course_id = n.course_id
    join public.v_summer_demand v on v.period_id = a.period_id and v.course_id = n.course_id
   where case a.tipo
           when 'precio'  then n.total is not null and v.interested > 0 and n.total is distinct from t.total
           when 'docente' then n.docentes is not null and n.docentes is distinct from t.docentes
           else n.horario is not null and n.horario is distinct from t.horario end;

  update public.telegram_avisos set cambios = v_cambios where id = a.id;
  return v_cambios;
end $$;

-- Igual que antes, y además guarda lo que se acaba de avisar
create or replace function public.telegram_repartir(p_aviso_id bigint, p_desde timestamptz, p_texto text)
returns int language plpgsql security invoker set search_path = ''
as $$
declare
  n int;
  a public.telegram_avisos;
begin
  update public.telegram_avisos set estado = 'enviando', texto = p_texto
   where id = p_aviso_id and estado = 'pendiente' and enviar_desde = p_desde returning * into a;
  if not found then return 0; end if;
  update public.telegram_cursos t
     set total    = case when a.tipo = 'precio'  then (c ->> 'guardar')::numeric else t.total end,
         docentes = case when a.tipo = 'docente' then c ->> 'guardar' else t.docentes end,
         horario  = case when a.tipo = 'horario' then c ->> 'guardar' else t.horario end
    from jsonb_array_elements(coalesce(a.cambios, '[]')) c
   where t.period_id = a.period_id and t.course_id = (c ->> 'course_id')::uuid;
  insert into public.telegram_entregas (aviso_id, chat_id)
  select p_aviso_id, s.chat_id
    from public.telegram_suscriptores s, public.telegram_config c
   where s.activo and not s.bloqueado and (c.modo = 'todos' or (c.modo = 'prueba' and s.es_prueba));
  get diagnostics n = row_count;
  if n = 0 then update public.telegram_avisos set estado = 'omitido' where id = p_aviso_id; end if;
  return n;
end $$;

revoke all on function
  public.telegram_cursos_ahora(uuid), public.telegram_anotar_cambio(uuid, text), public.telegram_costo_cambio(),
  public.telegram_curso_cambio(), public.telegram_docente_cambio(), public.telegram_horario_cambio(),
  public.telegram_ver_cambios(bigint)
  from public, anon, authenticated;
grant execute on function public.telegram_cursos_ahora(uuid), public.telegram_ver_cambios(bigint) to service_role;

-- Un verano ya empezado parte de como está hoy: solo se avisa lo que cambie desde ahora
insert into public.telegram_cursos (period_id, course_id, total, docentes, horario)
select ap.id, n.course_id, n.total, n.docentes, n.horario
  from public.academic_periods ap cross join lateral public.telegram_cursos_ahora(ap.id) n
 where ap.type = 'verano' and ap.is_active;
