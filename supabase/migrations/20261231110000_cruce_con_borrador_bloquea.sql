-- «Armar horarios» en verano: un bloque que choca con un curso del mismo ciclo, o con un aula ocupada, ya no entra aunque el
-- otro horario todavía no se comparta (Helfer, 1 ene). Antes se podía «Agregar de todos modos» y ganaba el primero en compartir:
-- valía cuando cada docente armaba el suyo; ahora la secretaría arma todos y ve la hora ocupada.
-- Los alumnos en común entre cursos de ciclos distintos siguen siendo solo un aviso.
do $do$
declare
  def text := pg_get_functiondef('public.summer_check_slot(uuid, uuid, smallint, time, time, uuid)'::regprocedure);
  r text[];
begin
  foreach r slice 1 in array array[
    [$a$when cyc is null then 'aviso' when committed then 'regla' else 'regla_borrador' end$a$, $b$when cyc is null then 'aviso' else 'regla' end$b$],
    [$a$when cyc is not null and committed then format('Es del mismo ciclo (%s) y ya está compartido, así que no pueden cruzarse.', cyc)$a$,
     $b$when cyc is not null then format('Es del mismo ciclo (%s), así que no pueden cruzarse. Elige otra hora.', cyc)$b$],
    [$a$
        when cyc is not null then format('Es del mismo ciclo (%s) y todavía no se comparte: el primero que comparta conserva la hora.', cyc)$a$, ''],
    [$a$select case when l.status <> 'borrador' or l.shared_at is not null then 'regla' else 'regla_borrador' end,$a$, $b$select 'regla',$b$],
    [$a$case when l.status <> 'borrador' or l.shared_at is not null
        then 'Ese horario ya está compartido. Elige otra aula u otra hora.'
        else 'Todavía no se comparte: el primero que comparta conserva el aula.' end$a$, $b$'Elige otra aula u otra hora.'$b$],
    [$a$order by case severity when 'regla' then 0 when 'regla_borrador' then 1 else 2 end$a$, $b$order by case severity when 'regla' then 0 else 1 end$b$]
  ] loop
    if position(r[1] in def) = 0 then raise exception 'summer_check_slot cambió: falta «%»', r[1]; end if;
    def := replace(def, r[1], r[2]);
  end loop;
  execute def;
end $do$;
