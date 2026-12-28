-- El 27 de diciembre, con cientos de alumnos a la vez, avisar cada voto a todas las páginas abiertas
-- saturó el plan gratis. La web ahora lee la demanda cada 2 minutos, así que la tabla sale de Realtime.
-- Para volver atrás: alter publication supabase_realtime add table public.summer_demand_counts;
do $$
begin
  if exists (select 1 from pg_publication_tables
             where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'summer_demand_counts') then
    alter publication supabase_realtime drop table public.summer_demand_counts;
  end if;
end $$;
