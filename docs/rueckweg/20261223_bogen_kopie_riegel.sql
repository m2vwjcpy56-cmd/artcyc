-- Rückweg zu supabase/migrations/20261223_bogen_kopie_riegel.sql: Funktion und Trigger
-- wie vorher (Abzug der Live-Datenbank vom 23.12.2026). Daten ändert er nicht; Kopien und
-- Zeitpunkte bleiben stehen. Danach überschreibt die alte Web-App die Kopien wieder.
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.wettkampf_programm_mitschreiben()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uebungen jsonb;
begin
  -- Nur wenn ein Programm dranhängt und noch keine Kopie da ist. Eine
  -- vorhandene Kopie wird NIE überschrieben: sie hält den Stand fest, der
  -- beim Wettkampf galt — das Programm darf sich seither geändert haben.
  if new.program_id is null then
    return new;
  end if;
  if jsonb_array_length(coalesce(new.pdf_ref -> 'program_snapshot', '[]'::jsonb)) > 0 then
    return new;
  end if;

  select p.exercises into uebungen from programs p where p.id = new.program_id;

  if uebungen is not null and jsonb_array_length(uebungen) > 0 then
    new.pdf_ref := coalesce(new.pdf_ref, '{}'::jsonb)
                   || jsonb_build_object('program_snapshot', uebungen);
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_wettkampf_programm_mitschreiben on public.competitions;
CREATE TRIGGER trg_wettkampf_programm_mitschreiben BEFORE INSERT OR UPDATE OF program_id, table1, table2, table3, table4 ON public.competitions FOR EACH ROW EXECUTE FUNCTION wettkampf_programm_mitschreiben();
commit;
