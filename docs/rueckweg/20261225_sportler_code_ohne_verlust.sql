-- Rückweg zu supabase/migrations/20261225_sportler_code_ohne_verlust.sql: die beiden Funktionen
-- Wort für Wort, wie sie am 25.12.2026 in der Datenbank standen.
-- ⚠️ Danach löscht das Einlösen eines Sportler-Codes das eigene Profil wieder samt Trainings, und
-- Fehlversuche zählen nicht mehr. Web und iPhone fragen dann vor dem Einlösen ohne Namen.
-- Vorher docs/rueckweg/20261225_trainer_entfernen.sql, falls jener Schritt schon drin ist.
begin;
set local lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.redeem_athlete_code(input_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  rec record; inv record;
  inv_found BOOLEAN; rec_found BOOLEAN;
  result JSONB; recent_failed_count INT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Nicht angemeldet'; END IF;

  -- Brute-Force-Schutz: alte Versuche aufräumen + Limit prüfen
  DELETE FROM public.claim_code_attempts WHERE attempted_at < now() - interval '1 hour';
  SELECT count(*) INTO recent_failed_count
    FROM public.claim_code_attempts
   WHERE user_id = auth.uid()
     AND attempted_at > now() - interval '1 hour';
  IF recent_failed_count >= 10 THEN
    RAISE EXCEPTION 'Zu viele falsche Versuche. Warte 1 Stunde und probiere es erneut.';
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
    INSERT INTO public.claim_code_attempts(user_id) VALUES (auth.uid());
    RAISE EXCEPTION 'Code ungültig oder bereits eingelöst';
  END IF;
  IF rec.auth_user_id = auth.uid() OR rec.created_by_coach_id = auth.uid() THEN
    RAISE EXCEPTION 'Du kannst deinen eigenen Code nicht einlösen';
  END IF;

  IF rec.auth_user_id IS NULL THEN
    -- Richtung 1: Sportler claimt einen vom Trainer angelegten Eintrag
    DELETE FROM public.athletes
     WHERE auth_user_id = auth.uid() AND created_by_coach_id IS NULL AND id != rec.id;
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

CREATE OR REPLACE FUNCTION public.mein_sportlerprofil_entfernen()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  mich uuid := auth.uid();
  meins uuid;
  n bigint;
begin
  if mich is null then raise exception 'nicht angemeldet'; end if;
  select id into meins from athletes where auth_user_id = mich limit 1;
  if meins is null then return 'keins'; end if;

  select (select count(*) from sessions         where athlete_id = meins)
       + (select count(*) from competitions     where athlete_id = meins)
       + (select count(*) from exercises        where athlete_id = meins)
       + (select count(*) from programs         where athlete_id = meins)
       + (select count(*) from goals            where athlete_id = meins)
       + (select count(*) from feedback_entries where athlete_id = meins)
       + (select count(*) from group_members    where athlete_id = meins)
       + (select count(*) from team_members     where athlete_id = meins or team_id = meins)
    into n;

  if n > 0 then return 'nicht_leer:' || n::text; end if;
  delete from athletes where id = meins;
  return 'ok';
end $function$;

drop function if exists public.sportler_code_info(text);
drop function if exists public.sportlerprofil_eintraege(uuid);

notify pgrst, 'reload schema';
commit;
