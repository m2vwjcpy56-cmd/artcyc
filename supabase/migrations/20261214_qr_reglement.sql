-- QR-Rückmeldung: Übungen aus dem Bestand, nicht aus alten Schreibweisen
--
-- Ruben am 14.12.2026: „Der QR-Code muss gehen. Da kann er ja auch auf das
-- Reglement zurückgreifen, individuelle Übungen gehen natürlich auch!"
--
-- DAS PROBLEM, das damit verschwindet:
-- `feedback_link_exercises` schlug dem Melder bisher die Übungsnamen aus den
-- VORHANDENEN RÜCKMELDUNGEN vor — also auch jeden Tippfehler, der je
-- eingetragen wurde. Wer „Lenkerstaddrehung" antippte, trug ihn weiter. Das
-- war die einzige Stelle, an der neue Tippfehler entstehen konnten: In beiden
-- Apps kommt der Name immer aus einer gewählten Übung, ein Freitextfeld gibt
-- es nicht.
--
-- Jetzt kommen die Vorschläge aus `exercises` — den echten Übungen, die der
-- Trainer angelegt hat. Die tragen eine Übungsnummer und einen Namen aus dem
-- Reglement. Damit ist der Name beim Melden von vornherein richtig, statt
-- hinterher zugeordnet werden zu müssen.
--
-- Die Übungen des Sportlers zuerst, dann die des Kontos — dieselbe Regel wie
-- in beiden Apps seit dem Umbau „Übungen je Sportler" (14.12.).

create or replace function public.feedback_link_exercises(input_code text, aid uuid)
returns table(code text, name text)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c    text := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));
  link feedback_links%rowtype;
  wem  uuid;
begin
  select * into link from feedback_links fl where fl.code = c and fl.revoked_at is null limit 1;
  if link.id is null then raise exception 'Dieser Link ist nicht (mehr) gültig.'; end if;
  if not public.feedback_link_passt(link, aid) then
    raise exception 'Sportler gehört nicht zu diesem Link.';
  end if;

  -- Wem gehört der Bestand, aus dem wir vorschlagen? Dem Konto, das den
  -- Sportler angelegt hat — der Melder selbst ist ja nicht angemeldet.
  select a.created_by_coach_id into wem from athletes a where a.id = aid;

  return query
    select coalesce(nullif(btrim(e.uci_code), ''), '') as code,
           btrim(e.name) as name
      from exercises e
     where e.deleted_at is null
       and coalesce(e.active, true)
       and btrim(coalesce(e.name, '')) <> ''
       and (e.owner_id = wem or e.owner_id is null)
       -- Übungen dieses Sportlers UND die des Kontos (athlete_id leer).
       and (e.athlete_id = aid or e.athlete_id is null)
     group by 1, 2
     -- Die Übungen des Sportlers nach oben, dann alphabetisch. Nicht nach
     -- Häufigkeit in den Rückmeldungen: Wer noch nie eine bekommen hat,
     -- stünde sonst ganz unten — und genau der braucht sie am ehesten.
     order by 2
     limit 60;
end
$function$;

comment on function public.feedback_link_exercises(text, uuid) is
  'Übungen für die QR-Rückmeldeseite — aus dem Übungsbestand, NICHT aus alten Rückmeldungs-Schreibweisen (sonst vererben sich Tippfehler).';

-- Reglement-Suche: Disziplin optional.
--
-- Vorher war '1er' die Vorgabe. „Lenkerstanddrehung" ist eine 2er-Übung —
-- wer sie suchte, fand nichts und tippte den Namen wieder von Hand. Dieselbe
-- Falle wie bei der Zuordnungs-Funktion, siehe
-- 20261214_uebung_vorschlagen_v2.sql.
-- DROP nötig: Die Funktion bekommt eine Spalte mehr (discipline), und
-- CREATE OR REPLACE darf die Rückgabeform nicht ändern. Eine zusätzliche
-- Spalte stört einen alten Client nicht — der liest sie einfach nicht.
drop function if exists public.feedback_link_uci_search(text, text, text);

create or replace function public.feedback_link_uci_search(
  input_code text, term text, disziplin text default null
)
returns table(code text, name text, points numeric, discipline text)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c text := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));
  q text := btrim(coalesce(term, ''));
begin
  if not exists (select 1 from feedback_links fl where fl.code = c and fl.revoked_at is null) then
    raise exception 'Dieser Link ist nicht (mehr) gültig.';
  end if;
  if length(q) < 2 then return; end if;

  return query
    select u.code, u.name_de, u.points, u.discipline
      from uci_exercises u
     where u.version = '2026'
       and (disziplin is null or disziplin = '' or u.discipline = disziplin)
       -- Wer mit einer Ziffer anfängt, meint die Übungsnummer.
       and case when q ~ '^[0-9]' then u.code ilike q || '%'
                else u.name_de ilike '%' || q || '%' end
     order by u.discipline, u.code
     limit 30;
end
$function$;

comment on function public.feedback_link_uci_search(text, text, text) is
  'Reglement-Suche für die QR-Seite. Disziplin optional — sonst findet man 2er-Übungen nicht.';
