-- =====================================================================
-- SICHA · Verano: un grupo por escuela en los cursos compartidos que son de
-- distinto ciclo en cada una (Helfer, 28 dic)
-- Excepción suya: Redacción y Comunicación (BRC01) sigue junta, sumando a las dos.
--
-- Cada curso partido tiene dos copias, «· ESTADÍSTICA» y «· ECONÓMICA», y cada
-- una está solo en el plan de su escuela. Como el verano se lleva por
-- course_id, cada copia tiene sus alumnos, mínimo, docente, horario, precio y
-- cruces. El curso original sigue siendo el del ciclo regular y el de los
-- prerrequisitos; en verano no se ofrece.
-- =====================================================================

alter table public.courses
  add column base_course_id   uuid references public.courses (id),
  add column summer_school_id uuid references public.schools (id),
  add constraint courses_copia_de_escuela check ((base_course_id is null) = (summer_school_id is null));

-- Las copias llevan el mismo código que su curso
alter table public.courses drop constraint courses_code_key;
create unique index courses_code_key on public.courses (code) where base_course_id is null;
create unique index courses_copia_key on public.courses (base_course_id, summer_school_id) where base_course_id is not null;

-- ---------- Los cuatro cursos (también la llama 01_catalogo.sql en una base nueva) ----------
create function public.create_school_courses() returns void
language sql security definer set search_path = ''
as $$
  insert into public.courses (code, name, credits, base_course_id, summer_school_id)
  select c.code, c.name || case s.code when 'EPIES' then ' · ESTADÍSTICA' else ' · ECONÓMICA' end, c.credits, c.id, s.id
    from public.courses c
    cross join public.schools s
   where c.code in ('BEG01', 'BEF01', 'FEA91', 'FEP01') and c.base_course_id is null
     and s.code in ('EPIES', 'EPIEC')
  on conflict do nothing;

  insert into public.plan_courses (plan_id, course_id, cycle, course_type, credits_override)
  select pc.plan_id, t.id, pc.cycle, pc.course_type, pc.credits_override
    from public.courses t
    join public.study_plans sp on sp.school_id = t.summer_school_id
    join public.plan_courses pc on pc.plan_id = sp.id and pc.course_id = t.base_course_id
  on conflict do nothing;

  insert into public.plan_prerequisites (plan_id, course_id, prerequisite_id)
  select pp.plan_id, t.id, pp.prerequisite_id
    from public.courses t
    join public.study_plans sp on sp.school_id = t.summer_school_id
    join public.plan_prerequisites pp on pp.plan_id = sp.id and pp.course_id = t.base_course_id
  on conflict do nothing;
$$;
revoke all on function public.create_school_courses() from public, anon, authenticated;
select public.create_school_courses();

-- ---------- Qué se ofrece en verano ----------
create or replace view public.v_plan_courses
with (security_invoker = true) as
  select sp.school_id,
         s.code as school_code,
         sp.id as plan_id,
         c.id as course_id,
         c.code as course_code,
         c.name as course_name,
         coalesce(pc.credits_override, c.credits) as credits,
         pc.cycle,
         pc.course_type,
         coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'name', p.name) order by p.code)
                     from public.plan_prerequisites pp
                     join public.courses p on p.id = pp.prerequisite_id
                    where pp.plan_id = pc.plan_id and pp.course_id = pc.course_id), '[]'::jsonb) as prerequisites,
         -- En verano se ofrecen sus copias por escuela, no este
         exists (select 1 from public.courses t where t.base_course_id = c.id) as split_by_school
  from public.plan_courses pc
  join public.study_plans sp on sp.id = pc.plan_id and sp.is_current
  join public.schools s on s.id = sp.school_id
  join public.courses c on c.id = pc.course_id and c.is_active;

do $do$
declare def text; r record;
begin
  for r in select * from (values
    ('my_eligible_courses', $a$    and not exists (select 1 from public.summer_course_settings scs$a$,
     $b$    and not v.split_by_school
    and not exists (select 1 from public.summer_course_settings scs$b$),
    -- El prerrequisito es siempre el curso original, aunque el alumno haya elegido la copia de su escuela
    ('submit_summer_survey', $a$(d ->> 'prerequisite_id')::uuid = any (v_ids)$a$,
     $b$(d ->> 'prerequisite_id')::uuid in (select coalesce(x.base_course_id, x.id) from public.courses x where x.id = any (v_ids))$b$),
    ('submit_summer_round2', $a$(pr ->> 'id')::uuid = any (v_ids)$a$,
     $b$(pr ->> 'id')::uuid in (select coalesce(x.base_course_id, x.id) from public.courses x where x.id = any (v_ids))$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    if (length(def) - length(replace(def, r.antes, ''))) / length(r.antes) <> 1 then
      raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 80);
    end if;
    execute replace(def, r.antes, r.despues);
  end loop;
end $do$;

-- Una pestaña del admin abierta desde antes todavía podría mandar el curso original
create function public.summer_only_school_courses() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.courses t where t.base_course_id = new.course_id) then
    raise exception 'En verano este curso se abre por separado para cada escuela. Recarga la página y elige el de Estadística o el de Económica.';
  end if;
  return new;
end $$;
revoke all on function public.summer_only_school_courses() from public, anon, authenticated;

-- ---------- Docentes del último ciclo regular ----------
-- La copia de una escuela propone a quienes dictaron las secciones de esa escuela
create or replace function public.summer_teacher_history()
returns table (course_id uuid, period_code text, section_code text, teacher_id uuid, teacher_name text)
language sql stable security definer set search_path = ''
as $$
  with v as (
    select course_id, period_code, section_code, teacher_name, category
      from public.v_schedule
     where public.is_admin() and period_type = 'regular' and teacher_name is not null
    union all
    select t.id, x.period_code, x.section_code, x.teacher_name, x.category
      from public.v_schedule x
      join public.sections s on s.id = x.section_id
      join public.courses t on t.base_course_id = x.course_id and t.summer_school_id = s.school_id
     where public.is_admin() and x.period_type = 'regular' and x.teacher_name is not null
  ), h as (
    select distinct on (v.course_id, v.period_code, v.teacher_name)
           v.course_id, v.period_code, v.section_code, v.teacher_name, coalesce(v.category::text = 'Teoria', false) as theory
    from v
    order by v.course_id, v.period_code, v.teacher_name, theory desc, v.section_code
  )
  select h.course_id, h.period_code, case when h.theory then h.section_code end, d.profile_id, h.teacher_name
  from h
  left join public.docentes d on d.full_name = h.teacher_name
  where h.period_code = (select max(x.period_code) from h x where x.course_id = h.course_id)
  order by h.course_id, h.theory desc, h.section_code, h.teacher_name
$$;

-- ---------- Cada voto, en el grupo de la escuela del alumno ----------
-- p_student null: todos. Los contadores de demanda se ajustan solos.
-- Quien está fijo en una carta no se mueve; quien llega a un curso con carta todavía no figura en ella.
create function public.move_votes_to_school_course(p_student uuid default null) returns void
language sql security definer set search_path = ''
as $$
  update public.summer_selections se
     set course_id = t.id,
         signature_pending = exists (select 1 from public.summer_course_settings c
                                      where c.period_id = ap.id and c.course_id = t.id and c.letter_at is not null)
    from public.summer_surveys sv, public.profiles p, public.academic_periods ap, public.courses cur, public.courses t
   where sv.id = se.survey_id and p.id = sv.student_id and ap.id = sv.period_id and cur.id = se.course_id
     and t.base_course_id = coalesce(cur.base_course_id, cur.id) and t.summer_school_id = p.school_id and t.id <> cur.id
     and ap.type = 'verano'
     and ap.state::text not in ('cursos_confirmados', 'confirmacion_pago', 'horario_publicado', 'cerrado')
     and (p_student is null or p.id = p_student)
     and (se.signature_pending or not exists (
           select 1 from public.summer_course_settings c
            where c.period_id = ap.id and c.course_id = se.course_id and c.letter_at is not null));
$$;
revoke all on function public.move_votes_to_school_course(uuid) from public, anon, authenticated;

-- Si se corrige la escuela de un alumno, su voto pasa al grupo de su nueva escuela
create function public.profiles_move_votes() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.move_votes_to_school_course(new.id);
  return null;
end $$;
revoke all on function public.profiles_move_votes() from public, anon, authenticated;
create trigger profiles_move_votes after update on public.profiles
  for each row when (old.school_id is distinct from new.school_id) execute function public.profiles_move_votes();

-- ---------- El verano en curso ----------
do $$
declare v_split uuid[] := array(select distinct base_course_id from public.courses where base_course_id is not null);
        v_periods uuid[] := array(select id from public.academic_periods where type = 'verano' and state::text <> 'cerrado');
begin
  if exists (select 1 from public.summer_course_settings
              where period_id = any (v_periods) and course_id = any (v_split) and status = 'confirmado') then
    raise exception 'Uno de los cuatro cursos ya está abierto en el verano en curso: hay que repartirlo a mano';
  end if;

  -- Mínimo, tope o descarte que ya tuviera el curso: vale para los dos grupos
  insert into public.summer_course_settings (period_id, course_id, min_interested, section_capacity, status)
  select s.period_id, t.id, s.min_interested, s.section_capacity, s.status
    from public.summer_course_settings s join public.courses t on t.base_course_id = s.course_id
   where s.period_id = any (v_periods);
  delete from public.summer_course_settings where period_id = any (v_periods) and course_id = any (v_split);

  perform public.move_votes_to_school_course();
  if exists (select 1 from public.summer_selections se join public.summer_surveys sv on sv.id = se.survey_id
              where sv.period_id = any (v_periods) and se.course_id = any (v_split)) then
    raise exception 'Quedaron votos sin escuela en los cursos que se separan';
  end if;
  delete from public.summer_demand_counts where period_id = any (v_periods) and course_id = any (v_split);
end $$;

create trigger summer_course_settings_por_escuela before insert or update of course_id on public.summer_course_settings
  for each row execute function public.summer_only_school_courses();
