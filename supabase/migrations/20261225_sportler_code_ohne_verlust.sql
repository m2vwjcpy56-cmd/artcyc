-- Sportler-Code einlösen löscht keine Trainings mehr.
--
-- Vorher: Wer einen Sportler-Code einlöste, verlor sein eigenes Sportlerprofil. Trainings,
-- Wettkämpfe, Ziele, Feedback und Block-Läufe hängen mit CASCADE daran und gingen ohne Warnung
-- und ohne Papierkorb mit. Beide Apps lösen einen Link (?sportler=CODE) schon beim Öffnen ein.
-- Nachher: Ein leeres Profil wird wie bisher ersetzt. Ist etwas darin, bricht das Einlösen mit
-- einer Erklärung ab, es ändert sich nichts, und der Code gilt weiter.
--
-- Warum abbrechen und nicht von selbst zusammenlegen: Öffnet die falsche Person den Link (ein
-- Elternteil, ein zweiter Trainer), wären danach die Trainings zweier Menschen vermischt, und das
-- lässt sich nicht zurücknehmen. Die Apps im Store fragen vorher nicht. Der Weg zum Zusammenlegen
-- ist schon da: Der Sportler lädt den Trainer in sein eigenes Profil ein, danach führt der Trainer
-- beide Einträge zusammen (merge_athlete). Dort entscheidet ein Mensch, der beide Einträge sieht.
--
-- Dazu in derselben Funktion:
--   * Fehlversuche zählen wirklich. RAISE nahm die gezählte Zeile gleich wieder zurück, die Sperre
--     nach zehn Versuchen griff nie. Jetzt kommt die Meldung als Antwort mit Status 400. Web und
--     iPhone lesen daraus denselben Fehler wie bisher.
--   * Eine abgelaufene Trainer-Einladung lässt sich nicht mehr einlösen. Einladungen ohne
--     Ablaufdatum gelten weiter.
--   * Fehler tragen eine Kennung, damit die Apps sie übersetzen können: AC001 eigenes Profil hat
--     Daten, AC002 Code falsch, AC003 Einladung abgelaufen, AC004 zu viele Versuche.
-- Und zwei Funktionen daneben:
--   * mein_sportlerprofil_entfernen() zählt auch Block-Läufe, sie gingen sonst still mit.
--   * sportler_code_info() sagt den Apps vor dem Einlösen, worum es geht. Sie ändert nichts.
--
-- Abwärtsverträglich: Namen, Angaben und Antwort bei Erfolg sind gleich. App-Fassungen, die die
-- Kennungen nicht kennen, zeigen den Text der Meldung oder „Code ungültig“.
--
-- ⚠️ Der noch nicht eingespielte Schritt 20261223_codes_in_eigene_tabellen.sql (Zweig
-- sofort-schutz) tauscht in redeem_athlete_code() eine Suchzeile, die es hiernach nicht mehr gibt
-- (Nr. 8, DELETE), und bricht dann ab, ohne etwas zu ändern. Nr. 8 und eigenes_profil_mitnehmen()
-- dort streichen; Nr. 2 (Ablaufdatum) ist hier auch schon erledigt. Umgekehrt bricht diese Datei
-- ab, wenn jener Schritt schon eingespielt ist.
--
-- Nach dem Einspielen prüfen: Als angemeldetes Testkonto einen erfundenen Code einlösen. Erwartet:
-- HTTP 400 mit code AC002 und eine neue Zeile in claim_code_attempts. Kommt 200, sofort zurück.
-- Rückweg: docs/rueckweg/20261225_sportler_code_ohne_verlust.sql

begin;
set local lock_timeout = '5s';

do $do$
begin
  if to_regclass('public.athlete_geheimcodes') is not null then
    raise exception 'Die Codes liegen schon in eigenen Tabellen. Diese Fassung liest noch athletes.claim_code.';
  end if;
end $do$;

-- Was an einem Sportler hängt. Eine Stelle für alle, die davon abhängig machen, ob er weg darf.
-- Auch Gelöschtes im Papierkorb zählt: es ginge endgültig mit. Prüft keine Rechte.
create or replace function public.sportlerprofil_eintraege(p_athlete uuid)
returns bigint
language sql
stable
security definer
set search_path to 'public'
as $function$
  select (select count(*) from sessions         where athlete_id = p_athlete)
       + (select count(*) from competitions     where athlete_id = p_athlete)
       + (select count(*) from exercises        where athlete_id = p_athlete)
       + (select count(*) from programs         where athlete_id = p_athlete)
       + (select count(*) from goals            where athlete_id = p_athlete)
       + (select count(*) from feedback_entries where athlete_id = p_athlete)
       + (select count(*) from block_runs       where athlete_id = p_athlete)
       + (select count(*) from group_members    where athlete_id = p_athlete)
       + (select count(*) from team_members     where athlete_id = p_athlete or team_id = p_athlete)
$function$;
revoke all on function public.sportlerprofil_eintraege(uuid) from public, anon, authenticated;

create or replace function public.mein_sportlerprofil_entfernen()
returns text
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  mich uuid := auth.uid();
  meins uuid;
  n bigint;
begin
  if mich is null then raise exception 'nicht angemeldet'; end if;
  -- Mit Sperre: Schickt ein anderes Gerät gerade ein Training, wartet es, statt zwischen Zählen
  -- und Löschen durchzurutschen.
  select id into meins from athletes where auth_user_id = mich limit 1 for update;
  if meins is null then return 'keins'; end if;

  n := sportlerprofil_eintraege(meins);
  if n > 0 then return 'nicht_leer:' || n::text; end if;
  delete from athletes where id = meins;
  return 'ok';
end $function$;

create or replace function public.redeem_athlete_code(input_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  rec record; inv record;
  inv_found BOOLEAN; rec_found BOOLEAN;
  result JSONB; recent_failed_count INT;
  meins uuid; trainings bigint; wettkaempfe bigint;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet'; END IF;

  -- Brute-Force-Schutz: alte Versuche aufräumen + Limit prüfen
  DELETE FROM public.claim_code_attempts WHERE attempted_at < now() - interval '1 hour';
  SELECT count(*) INTO recent_failed_count
    FROM public.claim_code_attempts
   WHERE user_id = auth.uid()
     AND attempted_at > now() - interval '1 hour';
  IF recent_failed_count >= 10 THEN
    RAISE EXCEPTION 'Zu viele falsche Versuche. Warte 1 Stunde und probiere es erneut.' USING ERRCODE = 'AC004';
  END IF;

  -- Code normalisieren (Großschrift, ohne Leer-/Bindestriche)
  input_code := upper(replace(replace(input_code, ' ', ''), '-', ''));

  -- A) Zuerst: moderner Trainer-Einladungs-Code (coach_invites)
  SELECT ci.*, a.name AS athlete_name, a.auth_user_id AS athlete_user
    INTO inv
    FROM coach_invites ci
    JOIN athletes a ON a.id = ci.athlete_id
   WHERE ci.claim_code = input_code AND ci.used_at IS NULL
   LIMIT 1;
  inv_found := FOUND;
  IF inv_found THEN
    IF inv.athlete_user = auth.uid() THEN
      RAISE EXCEPTION 'Du kannst deinen eigenen Code nicht einlösen';
    END IF;
    IF inv.expires_at < now() THEN
      RAISE EXCEPTION 'Diese Einladung ist abgelaufen. Bitte lass dir eine neue schicken.' USING ERRCODE = 'AC003';
    END IF;
    INSERT INTO athlete_coaches (athlete_id, coach_id)
    VALUES (inv.athlete_id, auth.uid()) ON CONFLICT DO NOTHING;
    UPDATE coach_invites
       SET used_at = now(), used_by_coach_id = auth.uid(), claim_code = NULL
     WHERE id = inv.id;
    UPDATE athletes
       SET created_by_coach_id = COALESCE(created_by_coach_id, auth.uid())
     WHERE id = inv.athlete_id;
    DELETE FROM public.claim_code_attempts WHERE user_id = auth.uid();
    RETURN jsonb_build_object(
      'athlete_id', inv.athlete_id, 'athlete_name', inv.athlete_name,
      'role_granted', 'coach', 'source', 'coach_invite'
    );
  END IF;

  -- B) Fallback: Legacy-Code direkt auf der athletes-Zeile
  SELECT * INTO rec
    FROM public.athletes
   WHERE claim_code = input_code AND claim_code_used_at IS NULL
   LIMIT 1;
  rec_found := FOUND;
  IF NOT rec_found THEN
    -- Zurückgeben statt RAISE: RAISE nähme die gezählte Zeile wieder zurück.
    INSERT INTO public.claim_code_attempts(user_id) VALUES (auth.uid());
    PERFORM set_config('response.status', '400', true);
    RETURN jsonb_build_object('code', 'AC002', 'message', 'Code ungültig oder bereits eingelöst',
                              'details', NULL, 'hint', NULL);
  END IF;
  IF rec.auth_user_id = auth.uid() OR rec.created_by_coach_id = auth.uid() THEN
    RAISE EXCEPTION 'Du kannst deinen eigenen Code nicht einlösen';
  END IF;

  IF rec.auth_user_id IS NULL THEN
    -- Richtung 1: Sportler claimt einen vom Trainer angelegten Eintrag.
    -- Ein Konto hat höchstens ein Profil. Das bisherige geht nur, wenn nichts daran hängt.
    SELECT id INTO meins FROM athletes WHERE auth_user_id = auth.uid();
    IF mein_sportlerprofil_entfernen() LIKE 'nicht_leer:%' THEN
      SELECT count(*) INTO trainings   FROM sessions     WHERE athlete_id = meins AND deleted_at IS NULL;
      SELECT count(*) INTO wettkaempfe FROM competitions WHERE athlete_id = meins AND deleted_at IS NULL;
      RAISE EXCEPTION USING ERRCODE = 'AC001',
        MESSAGE = format('Du hast schon ein eigenes Sportlerprofil mit Einträgen (Trainings: %s, Wettkämpfe: %s). '
          || 'Damit nichts verloren geht, wurde der Code nicht eingelöst. Lade stattdessen deinen Trainer in dein '
          || 'Profil ein. Er kann beide Einträge danach zusammenführen.', trainings, wettkaempfe),
        DETAIL = jsonb_build_object('trainings', trainings, 'competitions', wettkaempfe)::text;
    END IF;
    UPDATE public.athletes
       SET auth_user_id = auth.uid(), claim_code = NULL, claim_code_used_at = now()
     WHERE id = rec.id;
    result := jsonb_build_object('athlete_id', rec.id, 'athlete_name', rec.name,
                                 'role_granted', 'athlete', 'source', 'athlete_claim');
  ELSIF rec.created_by_coach_id IS NULL THEN
    -- Richtung 2: jemand bekommt per Code Trainer-/Lesezugriff auf diesen
    -- Sportler (z. B. "ich teile meine eigenen Daten"). KEINE Rollen-Sperre.
    UPDATE public.athletes
       SET created_by_coach_id = auth.uid(), claim_code = NULL, claim_code_used_at = now()
     WHERE id = rec.id;
    INSERT INTO athlete_coaches (athlete_id, coach_id)
    VALUES (rec.id, auth.uid()) ON CONFLICT DO NOTHING;
    result := jsonb_build_object('athlete_id', rec.id, 'athlete_name', rec.name,
                                 'role_granted', 'coach', 'source', 'legacy_athlete_code');
  ELSE
    RAISE EXCEPTION 'Sportler ist bereits verknüpft';
  END IF;

  DELETE FROM public.claim_code_attempts WHERE user_id = auth.uid();
  RETURN result;
END;
$function$;

-- Worum geht es bei diesem Code? Für die Frage vor dem Einlösen. Nur für Angemeldete; falsche Codes
-- zählen in dieselbe Sperre wie beim Einlösen, sonst wäre hier der Weg zum Durchprobieren.
--   status: offen | unbekannt | abgelaufen | gesperrt | eigener | vergeben
--   art:    sportler (der Eintrag wird meiner) | trainer (ich bekomme Zugriff)
--   belegt: mein bisheriges Profil hat Einträge, das Einlösen würde mit AC001 abbrechen
create or replace function public.sportler_code_info(input_code text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  c text := upper(replace(replace(coalesce(input_code, ''), ' ', ''), '-', ''));
  ich uuid := auth.uid();
  inv record;
  a athletes%rowtype;
  meins uuid;
  antwort jsonb;
begin
  if ich is null then raise exception 'Nicht angemeldet'; end if;
  delete from claim_code_attempts where attempted_at < now() - interval '1 hour';
  if (select count(*) from claim_code_attempts
       where user_id = ich and attempted_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('status', 'gesperrt');
  end if;

  -- Dieselbe Reihenfolge wie beim Einlösen: zuerst die Trainer-Einladung.
  select ci.expires_at, ci.invited_by, ci.athlete_id into inv
    from coach_invites ci where ci.claim_code = c and ci.used_at is null limit 1;
  if found then
    select * into a from athletes where id = inv.athlete_id;
    if a.auth_user_id = ich then return jsonb_build_object('status', 'eigener'); end if;
    if inv.expires_at < now() then return jsonb_build_object('status', 'abgelaufen'); end if;
    return jsonb_build_object('status', 'offen', 'art', 'trainer',
      'name', btrim(a.name || ' ' || coalesce(a.last_name, '')),
      'von', (select nullif(btrim(coalesce(p.display_name, '')), '') from profiles p where p.id = inv.invited_by));
  end if;

  -- Die Codes sollen in eine eigene Tabelle umziehen (20261223_codes_in_eigene_tabellen.sql).
  if to_regclass('public.athlete_geheimcodes') is not null then
    select s.* into a from athletes s join athlete_geheimcodes g on g.athlete_id = s.id
     where g.claim_code = c and s.claim_code_used_at is null limit 1;
  else
    select * into a from athletes where claim_code = c and claim_code_used_at is null limit 1;
  end if;
  if a.id is null then
    insert into claim_code_attempts (user_id) values (ich);
    return jsonb_build_object('status', 'unbekannt');
  end if;
  if a.auth_user_id = ich or a.created_by_coach_id = ich then return jsonb_build_object('status', 'eigener'); end if;
  if a.auth_user_id is not null and a.created_by_coach_id is not null then
    return jsonb_build_object('status', 'vergeben');
  end if;

  antwort := jsonb_build_object('status', 'offen',
    'art', case when a.auth_user_id is null then 'sportler' else 'trainer' end,
    'name', btrim(a.name || ' ' || coalesce(a.last_name, '')),
    'von', (select nullif(btrim(coalesce(p.display_name, '')), '') from profiles p
             where p.id = coalesce(a.auth_user_id, a.created_by_coach_id)));
  if a.auth_user_id is null then
    select id into meins from athletes where auth_user_id = ich;
    if sportlerprofil_eintraege(meins) > 0 then
      antwort := antwort || jsonb_build_object('belegt', true,
        'trainings',    (select count(*) from sessions     where athlete_id = meins and deleted_at is null),
        'competitions', (select count(*) from competitions where athlete_id = meins and deleted_at is null));
    end if;
  end if;
  return antwort;
end $function$;
revoke all on function public.sportler_code_info(text) from public, anon;
grant execute on function public.sportler_code_info(text) to authenticated;

notify pgrst, 'reload schema';
commit;
