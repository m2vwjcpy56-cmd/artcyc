-- ============================================================
-- Wettkämpfe überleben das Löschen ihres Programms
-- ============================================================
-- Am 16.12.2026 fiel auf, dass 93 von 162 Wettkämpfen zwar vollständige
-- Abzugsdaten hatten, aber niemand mehr sagen konnte, WELCHE Übung in
-- welcher Zeile steht. Ruben: „Wo sind die ganzen Daten hin? Das kann doch
-- nicht sein." — Die Zahlen waren nie weg, nur ihre Beschriftung.
--
-- URSACHE: competitions_program_id_fkey ist ON DELETE SET NULL. Wer ein
-- Programm löscht, löscht damit still die Zuordnung ALLER Wettkämpfe, die
-- darauf zeigen. Kein Fehler, keine Warnung — die Wertung sieht hinterher
-- aus wie eine reine Endergebnis-Erfassung.
--
-- LÖSUNG: Jeder Wettkampf trägt eine eigene Kopie der Programm-Übungen in
-- `pdf_ref.program_snapshot`. Sechs Wettkämpfe hatten die schon und waren
-- deshalb heil. Ab jetzt bekommt sie jeder, automatisch:
--
--   1. beim Anlegen/Ändern, sobald ein Programm dranhängt
--   2. beim Löschen eines Programms, BEVOR der Fremdschlüssel zuschlägt
--
-- Beides in der Datenbank statt in den Apps: Es wirkt sofort für Web UND
-- native, auch für alte Clients, die noch unterwegs sind.
-- ============================================================

-- ---------- 1. Beim Speichern eines Wettkampfs ----------
create or replace function wettkampf_programm_mitschreiben()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
$$;

drop trigger if exists trg_wettkampf_programm_mitschreiben on competitions;
create trigger trg_wettkampf_programm_mitschreiben
  before insert or update of program_id, table1, table2, table3, table4
  on competitions
  for each row
  execute function wettkampf_programm_mitschreiben();


-- ---------- 2. Bevor ein Programm verschwindet ----------
-- Greift bei echtem DELETE. Der Papierkorb (deleted_at) lässt die Zeile
-- stehen, dort passiert nichts — aber der pg_cron-Purge räumt sie später
-- hart weg, und spätestens DANN hätte es ohne diesen Trigger geknallt.
create or replace function programm_vor_loeschen_sichern()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.exercises is null or jsonb_array_length(old.exercises) = 0 then
    return old;
  end if;

  update competitions c
     set pdf_ref = coalesce(c.pdf_ref, '{}'::jsonb)
                   || jsonb_build_object('program_snapshot', old.exercises)
   where c.program_id = old.id
     and jsonb_array_length(coalesce(c.pdf_ref -> 'program_snapshot', '[]'::jsonb)) = 0;

  return old;
end;
$$;

drop trigger if exists trg_programm_vor_loeschen_sichern on programs;
create trigger trg_programm_vor_loeschen_sichern
  before delete on programs
  for each row
  execute function programm_vor_loeschen_sichern();


-- ---------- 3. Bestand nachtragen ----------
-- Die 65 Wettkämpfe, die heute noch ein Programm haben, aber keine Kopie.
-- Sie wären die nächsten gewesen.
update competitions c
   set pdf_ref = coalesce(c.pdf_ref, '{}'::jsonb)
                 || jsonb_build_object('program_snapshot', p.exercises)
  from programs p
 where p.id = c.program_id
   and c.deleted_at is null
   and jsonb_array_length(coalesce(p.exercises, '[]'::jsonb)) > 0
   and jsonb_array_length(coalesce(c.pdf_ref -> 'program_snapshot', '[]'::jsonb)) = 0;
