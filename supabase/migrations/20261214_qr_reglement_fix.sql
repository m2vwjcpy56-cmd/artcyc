-- Korrektur: Der Übungsbestand hängt am LINK, nicht am Sportler-Eintrag
--
-- In 20261214_qr_reglement.sql habe ich den Besitzer des Übungsbestands über
-- `athletes.created_by_coach_id` bestimmt. Der Durchlauf gegen die echten
-- Daten zeigte, warum das nicht trägt:
--
--   **65 von 72 Sportlern haben dort NULL.** Sie kamen über einen Import oder
--   eine Gruppe ins System, nicht über „Sportler anlegen". Mit `owner_id =
--   null` trifft die Bedingung nichts, und übrig blieben nur die drei
--   Übungen ganz ohne Besitzer — für JEDEN Sportler, egal wie viele
--   Rückmeldungen er hat. Gemessen: alle 13 Gruppenmitglieder bekamen genau
--   3 Vorschläge, auch der mit 43 Rückmeldungen.
--
-- Das ist derselbe Fehlertyp, der heute schon zweimal zugeschlagen hat:
-- `feedback_entries.created_by` ist bei den Importen leer, und
-- `athletes.discipline` bei allen. **Ein Feld, das die App füllt, ist bei
-- importierten Zeilen oft leer** — eine Abfrage darauf sieht dann gesund aus
-- und liefert trotzdem nichts.
--
-- Jetzt über `feedback_links.created_by`: Den Link hat der Trainer in der App
-- angelegt, das Feld ist immer gesetzt. Und es ist auch sachlich richtiger —
-- wer den Link ausgibt, stellt damit seinen Übungsbestand zur Auswahl.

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

  -- Der Trainer, der den Link ausgegeben hat. Rückfall auf den Ersteller des
  -- Sportlers, falls ein alter Link kein created_by trägt.
  wem := coalesce(link.created_by,
                  (select a.created_by_coach_id from athletes a where a.id = aid));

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
     -- Alphabetisch, nicht nach Häufigkeit in den Rückmeldungen: Wer noch nie
     -- eine bekommen hat, stünde sonst ganz unten — und genau der braucht sie
     -- am ehesten.
     order by 2
     limit 60;
end
$function$;
