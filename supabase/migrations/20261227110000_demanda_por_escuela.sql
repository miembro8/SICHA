-- =====================================================================
-- SICHA · Verano: en los cursos que comparten EPIES y EPIEC, la demanda se cuenta por escuela
-- =====================================================================
-- summer_demand_counts sigue siendo el total del curso; esta tabla lo reparte por escuela del alumno.
-- El aviso de «alcanzó el mínimo» pasa a ser por escuela.

create table public.summer_demand_by_school (
  period_id       uuid not null references public.academic_periods (id) on delete cascade,
  course_id       uuid not null references public.courses (id),
  school_id       uuid not null references public.schools (id),
  interested      int  not null default 0 check (interested >= 0),
  sure            int  not null default 0 check (sure >= 0),
  optional        int  not null default 0 check (optional >= 0),
  min_notified_at timestamptz,
  primary key (period_id, course_id, school_id)
);
create index summer_demand_by_school_course_idx on public.summer_demand_by_school (course_id);
create index summer_demand_by_school_school_idx on public.summer_demand_by_school (school_id);
comment on table public.summer_demand_by_school is 'Alumnos por curso de verano y escuela del alumno. Se actualiza sola con cada voto.';
comment on column public.summer_demand_counts.min_notified_at is 'Sin uso desde el 27 dic 2026: el aviso es por escuela (summer_demand_by_school)';

alter table public.summer_demand_by_school enable row level security;
revoke all on public.summer_demand_by_school from anon, authenticated;
grant select on public.summer_demand_by_school to authenticated;
create policy demand_by_school_read on public.summer_demand_by_school for select to authenticated using (true);
create trigger a_maintenance_guard before insert or update or delete on public.summer_demand_by_school
  for each statement execute function public.maintenance_guard();

-- Escuela del alumno: la de su registro oficial o, si no figura, la de su perfil (igual que my_academic_context)
create or replace function public.student_school(p_student_id uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select coalesce(sr.school_id, p.school_id)
  from public.profiles p
  left join public.student_records sr on sr.student_code = p.code
  where p.id = p_student_id
$$;

-- Vuelve a contar un curso. Quien llama ya tiene bloqueada su fila de summer_demand_counts,
-- así que dos votos a la vez en el mismo curso se cuentan uno después del otro.
create or replace function public.refresh_demand_by_school(p_period_id uuid, p_course_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare r record;
begin
  for r in
    select s.id as school_id, count(v.student_id)::int as interested,
           count(*) filter (where v.commitment = 'seguro')::int as sure,
           count(*) filter (where v.commitment = 'opcional')::int as optional
    from public.schools s
    left join (
      select sv.student_id, se.commitment, public.student_school(sv.student_id) as school_id
      from public.summer_selections se
      join public.summer_surveys sv on sv.id = se.survey_id
      where sv.period_id = p_period_id and se.course_id = p_course_id and se.withdrawn_at is null
    ) v on v.school_id = s.id
    group by s.id
  loop
    update public.summer_demand_by_school d
       set interested = r.interested, sure = r.sure, optional = r.optional
     where d.period_id = p_period_id and d.course_id = p_course_id and d.school_id = r.school_id;
    if not found and r.interested > 0 then
      insert into public.summer_demand_by_school (period_id, course_id, school_id, interested, sure, optional)
      values (p_period_id, p_course_id, r.school_id, r.interested, r.sure, r.optional);
    end if;
  end loop;
end $$;

create or replace function public.bump_summer_demand()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_period uuid;
begin
  if tg_op in ('INSERT', 'UPDATE') and new.withdrawn_at is null then
    select period_id into v_period from public.summer_surveys where id = new.survey_id;
    insert into public.summer_demand_counts as d (period_id, course_id, interested, sure, optional)
    values (v_period, new.course_id, 1,
            (new.commitment is not distinct from 'seguro')::int, (new.commitment is not distinct from 'opcional')::int)
    on conflict (period_id, course_id) do update
      set interested = d.interested + 1, sure = d.sure + excluded.sure,
          optional = d.optional + excluded.optional, updated_at = now();
  end if;
  if tg_op in ('DELETE', 'UPDATE') and old.withdrawn_at is null then
    select period_id into v_period from public.summer_surveys where id = old.survey_id;
    update public.summer_demand_counts
       set interested = greatest(interested - 1, 0),
           sure       = greatest(sure - (old.commitment is not distinct from 'seguro')::int, 0),
           optional   = greatest(optional - (old.commitment is not distinct from 'opcional')::int, 0),
           updated_at = now()
     where period_id = v_period and course_id = old.course_id;
  end if;
  if v_period is not null then
    if tg_op <> 'DELETE' then perform public.refresh_demand_by_school(v_period, new.course_id); end if;
    if tg_op = 'DELETE' or old.course_id is distinct from new.course_id then
      perform public.refresh_demand_by_school(v_period, old.course_id);
    end if;
  end if;
  return null;
end $$;

-- ---------- Aviso de mínimo, por escuela ----------
drop trigger summer_demand_minimum on public.summer_demand_counts;
drop function public.notify_course_minimum(uuid, uuid, integer);

create function public.notify_course_minimum(p_period_id uuid, p_course_id uuid, p_school_id uuid, p_min integer)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_shared boolean := (select count(distinct v.school_id) > 1 from public.v_plan_courses v where v.course_id = p_course_id);
  v_school text := (select code from public.schools where id = p_school_id);
begin
  perform public.notify(
    array(select ss.student_id from public.summer_selections sel
          join public.summer_surveys ss on ss.id = sel.survey_id
          where ss.period_id = p_period_id and sel.course_id = p_course_id
            and public.student_school(ss.student_id) = p_school_id),
    'demanda', 'Curso con demanda mínima',
    (select c.code || ' ' || c.name from public.courses c where c.id = p_course_id)
      || ' alcanzó ' || p_min || ' interesados' || case when v_shared then ' de tu escuela' else '' end
      || '. La apertura aún depende de la facultad.',
    '/verano');

  -- Sondeo 2: un curso que nadie ha abierto llegó al mínimo, lo decide el administrador
  if exists (select 1 from public.academic_periods where id = p_period_id and state::text = 'confirmacion_final')
     and not exists (select 1 from public.summer_course_settings
                     where period_id = p_period_id and course_id = p_course_id and status in ('confirmado', 'descartado')) then
    perform public.notify(
      array(select id from public.profiles where role = 'admin' and is_active),
      'demanda', 'Un curso sin abrir llegó al mínimo',
      (select public.pretty_course_name(c.name) from public.courses c where c.id = p_course_id)
        || ' ya tiene ' || p_min || ' alumnos' || case when v_shared then ' de ' || v_school else '' end
        || '. Ábrelo y asigna docente antes de la decisión final; si no, no se abre.',
      '/admin/verano');
  end if;
end $$;

create or replace function public.notify_summer_minimum()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_min int;
begin
  if new.min_notified_at is not null then return new; end if;
  if tg_op = 'UPDATE' and new.interested <= old.interested then return new; end if;

  select coalesce(scs.min_interested, ap.default_min_interested) into v_min
  from public.academic_periods ap
  left join public.summer_course_settings scs on scs.period_id = ap.id and scs.course_id = new.course_id
  where ap.id = new.period_id;

  if new.interested >= v_min then
    new.min_notified_at := now();
    -- El alumno que acaba de entrar ya está en summer_selections (trigger AFTER de selections)
    perform public.notify_course_minimum(new.period_id, new.course_id, new.school_id, v_min);
  end if;
  return new;
end $$;
create trigger summer_demand_minimum
  before insert or update of interested on public.summer_demand_by_school
  for each row execute function public.notify_summer_minimum();

create or replace function public.notify_minimum_lowered()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_min int;
  v_school uuid;
begin
  select coalesce(new.min_interested, ap.default_min_interested) into v_min
  from public.academic_periods ap where ap.id = new.period_id;

  for v_school in
    update public.summer_demand_by_school d
       set min_notified_at = now()
     where d.period_id = new.period_id and d.course_id = new.course_id
       and d.min_notified_at is null and d.interested >= v_min
    returning d.school_id
  loop
    perform public.notify_course_minimum(new.period_id, new.course_id, v_school, v_min);
  end loop;
  return null;
end $$;

-- Con escuela: solo los alumnos de esa escuela (antes sumaba a los de la otra que pedían un curso compartido)
create or replace function public.summer_interested_students(p_period_id uuid, p_school_id uuid default null)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(distinct sv.student_id)::int
  from public.summer_surveys sv
  join public.summer_selections se on se.survey_id = sv.id and se.withdrawn_at is null
  where sv.period_id = p_period_id
    and (p_school_id is null or public.student_school(sv.student_id) = p_school_id)
$$;

revoke all on function
  public.student_school(uuid), public.refresh_demand_by_school(uuid, uuid),
  public.notify_course_minimum(uuid, uuid, uuid, integer)
  from public, anon, authenticated;

-- Votos que ya existan. Los que ya habían alcanzado el mínimo no se avisan otra vez.
insert into public.summer_demand_by_school (period_id, course_id, school_id, interested, sure, optional, min_notified_at)
select x.period_id, x.course_id, x.school_id, count(*), count(*) filter (where x.commitment = 'seguro'),
       count(*) filter (where x.commitment = 'opcional'), max(x.min_notified_at)
from (
  select sv.period_id, se.course_id, public.student_school(sv.student_id) as school_id, se.commitment, d.min_notified_at
  from public.summer_selections se
  join public.summer_surveys sv on sv.id = se.survey_id
  left join public.summer_demand_counts d on d.period_id = sv.period_id and d.course_id = se.course_id
  where se.withdrawn_at is null
) x
where x.school_id is not null
group by x.period_id, x.course_id, x.school_id;
