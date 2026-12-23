-- Der Bogen behält die Übungen, mit denen er gewertet wurde (23.12.2026).
--
-- Die Abzüge hängen am Listenplatz, also zählt die Kopie in pdf_ref.program_snapshot
-- und nicht das heutige Programm. Die Live-Web-App schreibt sie aber bei jedem Sichern
-- aus dem heutigen Programm neu, und das iPhone schickt sie bei einem anderen Programm
-- nicht mit. Beides fängt die Datenbank ab, auch für alte Versionen:
--   anderes Programm, keine neue Kopie dabei  → Kopie aus dem neuen Programm
--   gleiches Programm, andere Kopie           → nur mit neuerem program_snapshot_at
--   Kopie oder ganzes pdf_ref fehlt           → die alte bleibt
-- Wer eine Kopie von Hand per SQL berichtigt, muss program_snapshot_at mit erneuern.
--
-- EINSPIELEN, BEVOR die Web-App live geht, die zuerst die Kopie zeigt.
-- Vorher:   python3 -I scripts/sicherung.py --vor "bogen-kopie-riegel"
-- Rückweg:  docs/rueckweg/20261223_bogen_kopie_riegel.sql
-- Nachher muss 'ok' kommen:
--   select case
--     when (select prosrc not like '%program_snapshot_at%' from pg_proc
--            where oid = 'public.wettkampf_programm_mitschreiben()'::regprocedure) then 'ALTE FUNKTION'
--     when not exists (select 1 from pg_trigger where tgrelid = 'public.competitions'::regclass
--            and tgname = 'trg_wettkampf_programm_mitschreiben' and tgenabled = 'O'
--            and pg_get_triggerdef(oid) like '%pdf_ref%') then 'ALTER TRIGGER'
--     when exists (select 1 from public.competitions c join public.programs p on p.id = c.program_id
--            where c.deleted_at is null and p.exercises <> '[]'::jsonb
--              and coalesce(c.pdf_ref -> 'program_snapshot', '[]'::jsonb) in ('[]'::jsonb, 'null'::jsonb)) then 'BOGEN OHNE KOPIE'
--     else 'ok' end as ergebnis;
begin;
set local lock_timeout = '5s';

create or replace function public.wettkampf_programm_mitschreiben()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  alte     jsonb;
  neue     jsonb := new.pdf_ref -> 'program_snapshot';
  frisch   boolean;
  uebungen jsonb;
  titel    text;
begin
  if jsonb_typeof(neue) is distinct from 'array' or neue = '[]'::jsonb then neue := null; end if;
  if tg_op = 'UPDATE' then alte := old.pdf_ref -> 'program_snapshot'; end if;
  if jsonb_typeof(alte) is distinct from 'array' or alte = '[]'::jsonb then alte := null; end if;

  if alte is not null then
    -- Beide Apps schreiben UTC als ISO-Text; ein cast ließe bei einem kaputten Wert das Sichern scheitern.
    frisch := neue is not null
      and coalesce(new.pdf_ref ->> 'program_snapshot_at', '') > coalesce(old.pdf_ref ->> 'program_snapshot_at', '') collate "C";
    if frisch then return new; end if;

    if new.program_id is not null and new.program_id is distinct from old.program_id then
      if neue <> alte then return new; end if;
      select p.exercises, p.name into uebungen, titel from programs p where p.id = new.program_id;
      if uebungen <> '[]'::jsonb then
        new.pdf_ref := coalesce(new.pdf_ref, old.pdf_ref) || jsonb_build_object(
          'program_snapshot', uebungen, 'program_name', titel,
          'program_snapshot_at', to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
        return new;
      end if;
    end if;

    new.pdf_ref := coalesce(new.pdf_ref, old.pdf_ref) || (
      select jsonb_object_agg(key, value) from jsonb_each(old.pdf_ref)
       where key in ('program_snapshot', 'program_name', 'program_snapshot_at'));
    return new;
  end if;

  -- Noch keine Kopie da: wie bisher beim ersten Sichern anlegen.
  if new.program_id is null or neue is not null then return new; end if;
  select p.exercises into uebungen from programs p where p.id = new.program_id;
  if uebungen <> '[]'::jsonb then
    new.pdf_ref := coalesce(new.pdf_ref, '{}'::jsonb) || jsonb_build_object('program_snapshot', uebungen);
  end if;
  return new;
end;
$$;

-- pdf_ref gehört dazu: die Apps schicken nur geänderte Felder, ein UPDATE nur auf
-- pdf_ref liefe sonst am Riegel vorbei.
drop trigger if exists trg_wettkampf_programm_mitschreiben on public.competitions;
create trigger trg_wettkampf_programm_mitschreiben
  before insert or update of program_id, table1, table2, table3, table4, pdf_ref
  on public.competitions
  for each row
  execute function public.wettkampf_programm_mitschreiben();
commit;
