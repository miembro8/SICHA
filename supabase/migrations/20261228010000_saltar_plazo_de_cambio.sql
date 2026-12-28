-- Verano (Helfer, 27 dic): «Decisión final aplicada» pasa a llamarse «Plazo para cambiar de curso» y solo se usa
-- si algún curso elegido no se abre. Si todos se abren, se va directo del sondeo 2 cerrado a la confirmación final.
-- El estado en la base sigue siendo cursos_confirmados.

create function public.open_summer_payment_direct(p_period_id uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare v_list text;
begin
  if not public.is_admin() then raise exception 'Solo el administrador'; end if;
  perform 1 from public.academic_periods
    where id = p_period_id and type = 'verano' and state::text = 'sondeo_2_cerrado' for update;
  if not found then raise exception 'Solo se puede después de cerrar el sondeo 2'; end if;

  select string_agg(course_name, ', ') into v_list
    from public.summer_final_preview(p_period_id) where outcome = 'no_se_abre' and interested > 0;
  if v_list is not null then
    raise exception 'Estos cursos no se abren: %. Sus alumnos necesitan el plazo para cambiar de curso.', v_list;
  end if;
  if not exists (select 1 from public.summer_final_preview(p_period_id) where outcome <> 'no_se_abre') then
    raise exception 'Ningún curso se abre: no hay nada que confirmar';
  end if;

  -- Sin este plazo no hay nada que esperar, aunque se hubiera puesto la fecha antes del cierre
  update public.academic_periods set change_closes_at = null where id = p_period_id and change_closes_at is not null;

  -- Los dos pasos juntos: si falta un horario, un precio o la fecha, no se aplica ninguno.
  -- La marca evita el aviso intermedio: los alumnos reciben uno solo.
  perform set_config('sicha.sin_plazo', '1', true);
  perform public.set_period_state(p_period_id, 'cursos_confirmados');
  -- La etapa se saltó: no queda en el recorrido del periodo
  delete from public.period_state_history
   where id = (select max(id) from public.period_state_history where period_id = p_period_id and to_state::text = 'cursos_confirmados');
  perform public.set_period_state(p_period_id, 'confirmacion_pago', 'Todos los cursos se abren: sin plazo para cambiar');
  update public.period_state_history set from_state = 'sondeo_2_cerrado'
   where id = (select max(id) from public.period_state_history where period_id = p_period_id);
  perform set_config('sicha.sin_plazo', '', true);
end $$;
revoke all on function public.open_summer_payment_direct(uuid) from public, anon;
grant execute on function public.open_summer_payment_direct(uuid) to authenticated;

do $do$
declare def text; r record;
begin
  for r in select * from (values
    ('set_period_state', $a$      case when v.type = 'verano' and p_state::text in ('sondeo_2_cerrado', 'cursos_confirmados', 'horario_publicado')
           then participants$a$, $b$      case when p_state::text = 'cursos_confirmados' and current_setting('sicha.sin_plazo', true) = '1' then null
           when v.type = 'verano' and p_state::text in ('sondeo_2_cerrado', 'cursos_confirmados', 'horario_publicado')
           then participants$b$),
    ('set_period_state', $a$      'Decide si sigues o te retiras, y llena tus datos$a$,
     $b$      case when current_setting('sicha.sin_plazo', true) = '1' then 'Se abren todos los cursos elegidos. ' else '' end ||
      'Decide si sigues o te retiras, y llena tus datos$b$),
    ('set_period_state', $a$La confirmación final se abre después de la decisión final de cursos$a$,
     $b$La confirmación final se abre después del plazo para cambiar de curso$b$),
    ('summer_closed_missing_schedules', $a$no podrás aplicar la decisión final, salvo$a$, $b$no podrás pasar al siguiente paso, salvo$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    if (length(def) - length(replace(def, r.antes, ''))) / length(r.antes) <> 1 then
      raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 80);
    end if;
    execute replace(def, r.antes, r.despues);
  end loop;
end $do$;
