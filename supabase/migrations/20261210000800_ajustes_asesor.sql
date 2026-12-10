-- =====================================================================
-- SICHA · Ajustes sugeridos por el asesor de Supabase (rendimiento)
-- 1) Las políticas "for all" (admin y similares) se separan en
--    insert/update/delete: la lectura ya la cubre la política *_read,
--    así cada SELECT evalúa una sola política.
-- 2) Índices para todas las llaves foráneas que no tenían uno.
-- (El aviso de search_path en timerange/timemultirange no se puede corregir:
-- son constructores automáticos del tipo, propiedad de Supabase, y no ejecutan código.)
-- =====================================================================

-- 1) Separar políticas "for all" que conviven con una política de lectura
do $$
declare p record; a text;
begin
  for p in
    select pol.tablename, pol.policyname, pol.roles, pol.qual, pol.with_check
    from pg_policies pol
    where pol.schemaname = 'public' and pol.cmd = 'ALL'
      and exists (select 1 from pg_policies r
                  where r.schemaname = 'public' and r.tablename = pol.tablename
                    and r.cmd = 'SELECT' and r.policyname <> pol.policyname)
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
    foreach a in array array['insert','update','delete'] loop
      execute format('create policy %I on public.%I for %s to %s %s %s',
        p.policyname || '_' || a, p.tablename, a,
        array_to_string(p.roles, ', '),
        case when a <> 'insert' then 'using (' || p.qual || ')' else '' end,
        case when a <> 'delete' then 'with check (' || coalesce(p.with_check, p.qual) || ')' else '' end);
    end loop;
  end loop;
end $$;

-- 2) Índices para llaves foráneas sin índice
do $$
declare fk record;
begin
  for fk in
    select c.conrelid::regclass as tbl, c.conname,
           string_agg(quote_ident(a.attname), ', ' order by k.ord) as cols
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace and n.nspname = 'public'
    cross join lateral unnest(c.conkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey
          and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] <@ c.conkey)
    group by c.conrelid, c.conname
  loop
    execute format('create index if not exists %I on %s (%s)', fk.conname || '_idx', fk.tbl, fk.cols);
  end loop;
end $$;

