-- Limpieza de lo que ya no se usa (aprobada por Helfer el 25 dic 2026).
--   Tablas:   debtors, exam_bank, exam_types (deudas y banco de exámenes ya no están en la web)
--   Columnas: vacías y sin lectores en la web, las funciones ni el bot
--   Vistas:   v_mis_cursos, v_mis_secciones · Función: withdraw_summer_survey
-- summer_selections.has_failed / failed_count se quitan aparte, después del PR 18.

set local lock_timeout = '5s';

-- Si alguien cargó datos entre la revisión y hoy, no se borra nada
do $$
begin
  if exists (select 1 from public.debtors) or exists (select 1 from public.exam_bank)
     or exists (select 1 from public.academic_periods where starts_on is not null or ends_on is not null)
     or exists (select 1 from public.schedule_proposals where parent_id is not null or note is not null)
     or exists (select 1 from public.saved_schedules where name <> 'Mi horario')
     or exists (select 1 from public.student_records where updated_by is not null)
     or exists (select 1 from storage.objects where bucket_id = 'exams') then
    raise exception 'Hay datos en algo que se iba a borrar: revisar antes de continuar';
  end if;
end $$;

drop view public.v_mis_secciones;
drop view public.v_mis_cursos;
drop function public.withdraw_summer_survey(uuid);

-- Igual que antes, sin has_debt (era lo único que leía debtors)
drop function public.my_academic_context(uuid);
create function public.my_academic_context(p_period_id uuid default null)
returns table (student_code text, school_id uuid, school_code text, official_credits int,
               declared_recent_credits int, total_credits int, relative_cycle smallint, has_record boolean)
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.profiles where id = auth.uid())
  select
    me.code,
    coalesce(sr.school_id, me.school_id),
    sc.code,
    coalesce(sr.total_credits_approved, 0),
    coalesce(sv.declared_recent_credits, 0),
    coalesce(sr.total_credits_approved, 0) + coalesce(sv.declared_recent_credits, 0),
    public.relative_cycle_for(coalesce(sr.school_id, me.school_id),
      coalesce(sr.total_credits_approved, 0) + coalesce(sv.declared_recent_credits, 0)),
    sr.student_code is not null
  from me
  left join public.student_records sr on sr.student_code = me.code
  left join public.schools sc on sc.id = coalesce(sr.school_id, me.school_id)
  left join public.summer_surveys sv on sv.student_id = me.id and sv.period_id = p_period_id
$$;
revoke all on function public.my_academic_context(uuid) from public, anon;
grant execute on function public.my_academic_context(uuid) to authenticated, service_role;

drop table public.exam_bank;
drop table public.exam_types;
drop table public.debtors;

-- Permisos de la carpeta de exámenes. La carpeta (bucket) vacía se borra desde Storage:
-- Supabase no deja borrarla por SQL.
drop policy if exists exams_read on storage.objects;
drop policy if exists exams_write on storage.objects;
drop policy if exists exams_delete on storage.objects;

alter table public.academic_periods   drop column starts_on, drop column ends_on;
alter table public.schedule_proposals drop column parent_id, drop column note;
alter table public.saved_schedules    drop column name;
alter table public.student_records    drop column updated_by;
