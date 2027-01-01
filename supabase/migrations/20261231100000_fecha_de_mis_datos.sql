-- «Mis datos» se cierra con el formulario de pago (Helfer, 1 ene): desde ahí se arma el Excel con los nombres, y un cambio
-- del alumno ya no llegaría. El administrador todavía puede atender los avisos que quedaron. Se abre otra vez al terminar el verano.

-- Hasta cuándo se pueden avisar errores. Nulo: todavía no hay fecha
create function public.my_data_deadline()
returns timestamptz language sql stable security definer set search_path = ''
as $$
  select payment_closes_at from public.academic_periods
   where type = 'verano' and is_active and payment_form_opened_at is not null
   order by payment_closes_at limit 1
$$;
revoke execute on function public.my_data_deadline() from public, anon;
grant execute on function public.my_data_deadline() to authenticated;

do $do$
declare def text; nuevo text; f text;
begin
  foreach f in array array['confirm_my_data', 'report_my_data'] loop
    def := pg_get_functiondef(('public.' || f)::regproc);
    nuevo := replace(def, $a$raise exception 'Solo los estudiantes revisan sus datos'; end if;$a$,
      $b$raise exception 'Solo los estudiantes revisan sus datos'; end if;
  if public.my_data_deadline() <= now() then raise exception 'El plazo para avisar errores en tus datos ya cerró. Escríbele al tercio estudiantil.'; end if;$b$);
    if nuevo = def then raise exception '% cambió', f; end if;
    execute nuevo;
  end loop;
end $do$;
