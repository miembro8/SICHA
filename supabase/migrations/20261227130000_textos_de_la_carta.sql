-- Verano: al alumno nuevo no le basta su firma (Helfer, 27 dic). Debe mandar la carta completa, donde ya figure
-- entre quienes piden el curso y asumen el precio. Solo cambian los textos de 20261227120000; la regla es la misma.
comment on column public.summer_selections.signature_pending is
  'Eligió un curso que ya tenía carta y falta que el admin confirme que figura en ella. Mientras tanto no cuenta en la demanda. Se cambia con confirm_summer_signature.';
do $do$
declare def text; r record;
begin
  for r in select * from (values
    ('confirm_summer_signature', $a$no se agregan más firmas$a$, $b$ya no se agrega a nadie a la carta$b$),
    ('confirm_summer_signature', $a$: tu firma ya está registrada$a$, $b$: ya estás en la carta$b$),
    ('summer_drop_unsigned', $a$Se abre con carta y tu firma no llegó antes del cierre del sondeo 2.$a$,
     $b$Se abre con carta y no llegó una que te incluya antes del cierre del sondeo 2.$b$)
  ) t(f, antes, despues) loop
    def := pg_get_functiondef(('public.' || r.f)::regproc);
    if (length(def) - length(replace(def, r.antes, ''))) / length(r.antes) <> 1 then
      raise exception '% cambió: revisar el reemplazo de %', r.f, left(r.antes, 60);
    end if;
    execute replace(def, r.antes, r.despues);
  end loop;
end $do$;
