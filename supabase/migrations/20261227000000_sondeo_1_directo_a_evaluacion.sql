-- Al cerrar el sondeo 1, el verano pasa directo a «Cursos en evaluación».
-- «Sondeo 1 cerrado» no agregaba nada: había que apretar un botón más para seguir.
-- El valor 'sondeo_cerrado' se conserva porque aparece en el historial.
do $$
declare
  r     record;
  v_old text;
  v_new text;
begin
  for r in select * from (values
    ('close_due_surveys', $q$then 'sondeo_cerrado' else$q$, $q$then 'cursos_en_evaluacion' else$q$),
    ('set_period_state',
     $q$prev := v.state::text;$q$,
     $q$prev := v.state::text;

  -- El verano ya no se detiene en «sondeo 1 cerrado»
  if v.type = 'verano' and p_state::text = 'sondeo_cerrado' then p_state := 'cursos_en_evaluacion'; end if;$q$),
    ('set_period_state',
     $q$  elsif p_state::text in ('sondeo_abierto',$q$,
     $q$  elsif v.type = 'verano' and p_state::text = 'cursos_en_evaluacion' then
    -- Solo al cerrar el sondeo 1, no al volver desde una etapa posterior
    if prev = 'sondeo_abierto' then
      perform public.notify(array(select id from public.profiles where role = 'student' and is_active),
        'sondeo', v.name || ': sondeo cerrado', 'El sondeo cerró. Ya no se aceptan cambios.', '/verano');
    end if;
  elsif p_state::text in ('sondeo_abierto',$q$)
  ) t(f, a, b) loop
    v_old := pg_get_functiondef(('public.' || r.f)::regproc);
    v_new := replace(v_old, r.a, r.b);
    if v_new = v_old then raise exception 'No se encontró el texto por cambiar en %: %', r.f, r.a; end if;
    execute v_new;
  end loop;
end $$;
