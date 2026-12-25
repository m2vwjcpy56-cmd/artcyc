-- Fehlversuche beim Gruppen-Beitritt und beim Rückmelde-Link zählen wirklich.
--
-- Beide Funktionen schrieben den Fehlversuch auf und warfen danach einen Fehler. Damit nahm die
-- Datenbank auch die gezählte Zeile zurück, die Sperren (10 je Konto, 20 je Link-Anfang) griffen nie.
--
-- join_group: Die Meldung kommt jetzt als Antwort mit Status 400, gleicher Text und gleiche Kennung
--   wie bisher. Dafür muss die Funktion jsonb zurückgeben. Bei Erfolg steht in der Antwort dieselbe
--   Kennung der Gruppe wie vorher ("…" als Text), für die Apps ändert sich nichts.
-- feedback_link_open: Ein ungültiger Link gibt eine leere Liste statt eines Fehlers. Web und iPhone
--   zeigen dafür schon immer „Dieser Link ist nicht (mehr) gültig“.
--
-- Nach dem Einspielen prüfen: join_group mit erfundenem Code als Testkonto. Erwartet: HTTP 400,
-- „Code unbekannt“, eine neue Zeile in claim_code_attempts. Kommt 200, sofort zurück.
-- Rückweg: docs/rueckweg/20261225_fehlversuche_zaehlen.sql

begin;
set local lock_timeout = '5s';

-- Der Rückgabetyp ändert sich, das geht nicht mit „create or replace“. Die Zeile
-- „where join_code = …“ steht Wort für Wort wie vorher da, weil
-- 20261223_codes_in_eigene_tabellen.sql (noch nicht eingespielt) genau sie tauscht.
do $do$
begin
  if to_regclass('public.group_codes') is not null then
    raise exception 'Die Codes liegen schon in eigenen Tabellen. Diese Fassung liest noch groups.join_code.';
  end if;
end $do$;

drop function public.join_group(text, uuid);
create function public.join_group(input_code text, chosen_athlete uuid default null::uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare gid uuid; mein_athlet uuid; fehlversuche int;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;

  delete from claim_code_attempts where attempted_at < now() - interval '1 hour';
  select count(*) into fehlversuche from claim_code_attempts
   where user_id = auth.uid() and attempted_at > now() - interval '1 hour';
  if fehlversuche >= 10 then
    raise exception 'Zu viele falsche Versuche. Warte eine Stunde.';
  end if;

  select id into gid from groups
   where join_code = upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'))
     and deleted_at is null
   limit 1;
  if gid is null then
    -- Zurückgeben statt „raise“: das nähme die gezählte Zeile wieder zurück.
    insert into claim_code_attempts (user_id, attempted_at) values (auth.uid(), now());
    perform set_config('response.status', '400', true);
    return jsonb_build_object('code', 'P0001', 'message', 'Code unbekannt', 'details', null, 'hint', null);
  end if;

  if chosen_athlete is not null then
    if not beitritts_profil(chosen_athlete) then
      raise exception 'Das Sportlerprofil gehoert nicht zu diesem Konto';
    end if;
    mein_athlet := chosen_athlete;
  else
    -- Altlast-Pfad für Clients, die den Parameter noch nicht schicken: das
    -- älteste eigene Profil, damit die Wahl wenigstens reproduzierbar ist.
    select id into mein_athlet from athletes
     where auth_user_id = auth.uid() order by created_at nulls last, id limit 1;
  end if;

  insert into group_members (group_id, user_id, athlete_id, role, share, added_by)
  values (gid, auth.uid(), mein_athlet, 'sportler', 'feedback', auth.uid())
  on conflict (group_id, user_id) where user_id is not null
  do update set athlete_id = coalesce(excluded.athlete_id, group_members.athlete_id);

  return to_jsonb(gid);
end $function$;
grant execute on function public.join_group(text, uuid) to public, anon, authenticated, service_role;

-- Nur die eine Stelle tauschen, der Rest bleibt Wort für Wort.
do $do$
declare
  alt text := pg_get_functiondef('public.feedback_link_open(text)'::regprocedure);
  suche text := $x$insert into feedback_link_attempts (code_prefix) values (left(c, 4));
    raise exception 'Dieser Link ist nicht (mehr) gültig.';$x$;
begin
  if (length(alt) - length(replace(alt, suche, ''))) / length(suche) <> 1 then
    raise exception 'feedback_link_open sieht anders aus als erwartet';
  end if;
  execute replace(alt, suche, $x$insert into feedback_link_attempts (code_prefix) values (left(c, 4));
    return;   -- leere Liste = ungültig; „raise“ nähme die gezählte Zeile zurück$x$);
end $do$;

notify pgrst, 'reload schema';
commit;
