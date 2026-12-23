-- SICHA · En un ciclo se pueden aprobar como máximo 28 créditos (Helfer, 23 dic)
-- El límite anterior era 40. Los valores mayores ya guardados se bajan a 28.

update public.summer_surveys
   set declared_recent_credits = 28, updated_at = now()
 where declared_recent_credits > 28;

alter table public.summer_surveys
  drop constraint if exists summer_surveys_declared_recent_credits_check;
alter table public.summer_surveys
  add constraint summer_surveys_declared_recent_credits_check
  check (declared_recent_credits between 0 and 28);
