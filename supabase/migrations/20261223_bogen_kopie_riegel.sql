-- Der Bogen behält die Übungen, mit denen er gewertet wurde (23.12.2026).
--
-- Die Abzüge hängen am Listenplatz, also zählt die Kopie in pdf_ref.program_snapshot
-- und nicht das heutige Programm. Die Live-Web-App schreibt sie aber bei jedem Sichern
-- aus dem heutigen Programm neu, und das iPhone schickt sie bei einem anderen Programm
-- nicht mit. Beides fängt die Datenbank ab, auch für alte Versionen:
--   anderes Programm, keine neue Kopie dabei  → Kopie aus dem neuen Programm
--   gleiches Programm, andere Kopie           → nur mit neuerem program_snapshot_at. Sonst bleibt
--                                               die alte, und die Zeilen rücken darauf zurück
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
  jetzt    text := to_char(clock_timestamp() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  feld     text;
  vor      jsonb;
  nach     jsonb;
  zeilen   jsonb;
  fremd    boolean;
  geordnet jsonb := '{}';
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
          'program_snapshot', uebungen, 'program_name', titel, 'program_snapshot_at', jetzt);
        return new;
      end if;
    end if;

    -- Die Live-Web-App hat beim Öffnen auch die ZEILEN auf das heutige Programm umgeordnet:
    -- nach Kennung, wenn alle eine tragen, sonst nach Platz; was zu viel war, fiel weg. Hier
    -- kommt jede an ihren Platz in der alten Kopie zurück, Fehlendes aus dem alten Stand.
    -- Genauso macht es zurKopie in src/lib/bogenkopie.js.
    if neue <> alte then
      foreach feld in array array['table1', 'table2', 'table3', 'table4'] loop
        vor := to_jsonb(old) -> feld;
        nach := to_jsonb(new) -> feld;
        continue when nach = vor or jsonb_typeof(nach) is distinct from 'array';
        if jsonb_typeof(vor) is distinct from 'array' then vor := '[]'; end if;
        with k as (select u ->> 'id' as id, i from jsonb_array_elements(alte) with ordinality as x(u, i)),
        v as (select z, row_number() over (order by i) as i from jsonb_array_elements(vor) with ordinality as x(z, i)
               where jsonb_typeof(z) = 'object' and z ->> 'edge' is null),
        n as (select z, row_number() over (order by i) as i from jsonb_array_elements(nach) with ordinality as x(z, i)
               where jsonb_typeof(z) = 'object' and z ->> 'edge' is null),
        platz as (select i, k.id, v.z, case when v.z is null then k.id else v.z ->> 'exerciseId' end as anker
                    from k full join v using (i)),
        art as (select not exists (select 1 from jsonb_array_elements(neue) as x(u) where coalesce(u ->> 'id', '') = '')
                   and not exists (select 1 from platz where coalesce(anker, '') = '') as nach_kennung),
        paar as (select p.i, p.id, coalesce(m.z, p.z, '{}'::jsonb) as z, m.i as von
                   from platz p cross join art
                   left join lateral (select n.z, n.i from n
                                       where case when nach_kennung then n.z ->> 'exerciseId' = p.anker else n.i = p.i end
                                       order by n.i limit 1) m on true)
        select (select jsonb_agg(z - 'exerciseId' || case when id is null then '{}' else jsonb_build_object('exerciseId', id) end order by i) from paar)
               || coalesce((select jsonb_agg(z order by i) from jsonb_array_elements(nach) with ordinality as x(z, i)
                             where z ->> 'edge' is not null), '[]'::jsonb),
               exists (select 1 from n, jsonb_each_text(n.z) as w(name, wert)
                        where n.i not in (select von from paar where von is not null)
                          and ((name in ('cross', 'wave', 'bar', 'circle', 'schwPct', 'taktischePunkte')
                                and coalesce(wert, '') not in ('', '0')) or (name = 'included' and wert = 'false')))
          into zeilen, fremd;
        -- Eingetragen an einer Übung, die der alte Bogen nicht hat: dann gilt, was derjenige
        -- vor sich hatte, sonst wäre die Eingabe weg.
        if fremd then
          new.pdf_ref := new.pdf_ref || jsonb_build_object('program_snapshot_at', jetzt);
          return new;
        end if;
        geordnet := geordnet || jsonb_build_object(feld, zeilen);
      end loop;
      new := jsonb_populate_record(new, geordnet);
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
