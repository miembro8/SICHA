-- SICHA · Telegram también avisa cuando cierran los sondeos 1 y 2, a mano o por fecha (Helfer, 26 dic):
-- todo cambio de etapa del verano se avisa. El resto de la función queda igual.
create or replace function public.telegram_periodo_cambio()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_antes timestamptz;
  v_ahora timestamptz;
  v_etapa boolean;
begin
  if new.type <> 'verano' or not new.is_active then return null; end if;

  v_etapa := new.state is distinct from old.state
    and (new.state::text in ('sondeo_abierto', 'confirmacion_final', 'cursos_confirmados', 'horario_publicado')
      -- Los cierres, solo al avanzar: al volver atrás no se cerró nada
      or (new.state::text = 'cursos_en_evaluacion' and old.state::text = 'sondeo_abierto')
      or (new.state::text = 'sondeo_2_cerrado' and old.state::text = 'confirmacion_final'));
  if v_etapa then
    -- El aviso de etapa ya dice la fecha; el de la decisión final, además, los cursos
    update public.telegram_avisos set estado = 'omitido'
     where period_id = new.id and estado = 'pendiente'
       and (tipo = 'fecha' or (tipo = 'cursos' and new.state::text in ('cursos_confirmados', 'horario_publicado')));
    perform public.telegram_anotar(new.id, 'etapa', interval '2 minutes');
    return null;
  end if;

  -- La fecha límite que le toca a la etapa actual
  v_antes := case when new.state::text in ('configuracion', 'sondeo_abierto') then old.survey_closes_at
                  when new.state::text in ('cursos_en_evaluacion', 'confirmacion_final') then old.confirmation_closes_at
                  when new.state::text = 'cursos_confirmados' then old.change_closes_at end;
  v_ahora := case when new.state::text in ('configuracion', 'sondeo_abierto') then new.survey_closes_at
                  when new.state::text in ('cursos_en_evaluacion', 'confirmacion_final') then new.confirmation_closes_at
                  when new.state::text = 'cursos_confirmados' then new.change_closes_at end;
  if v_ahora > now()
     and (v_ahora is distinct from v_antes or not old.is_active)
     and not exists (select 1 from public.telegram_avisos
                      where period_id = new.id and tipo = 'etapa' and estado = 'pendiente') then
    perform public.telegram_anotar(new.id, 'fecha', interval '2 minutes');
  end if;
  return null;
end $$;
