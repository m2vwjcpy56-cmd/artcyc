-- ⛔ NOCH NICHT ANWENDEN — erst wenn beide Apps draußen sind.
--
-- Am 11.12.2026 angewandt und am selben Tag zurückgenommen: Die Datenbank
-- bedient ALLE Versionen gleichzeitig. Die laufende Web-App und TestFlight 264
-- fragen `join_code` und `claim_code` noch mit ab; mit dem Entzug antwortete
-- PostgREST ihnen 403, `fetchGroups` fing das ab und gab eine leere Liste
-- zurück — Ruben sah keine einzige Gruppe mehr und konnte auch keine anlegen.
--
-- Die Reihenfolge ist deshalb: erst beide Apps mit den neuen Abfragen
-- ausliefern (Web deployt, iOS-Build im Store), dann diese Datei anwenden.
-- Dieselbe Regel wie „Web nie live vor der eingereichten App-Store-Version",
-- nur für das Schema: eine Datenbank hat keine Versionen.
--
-- Zurücknehmen geht in einer Zeile:
--   grant select on public.groups   to authenticated;
--   grant select on public.athletes to authenticated;

-- Beitritts- und Einlöse-Codes gegen Mitlesen schützen (11.12.2026)
--
-- Beim Durchspielen der Einladungen gefunden: Ein einfaches Mitglied einer
-- Gruppe konnte `groups.join_code` über die REST-Schnittstelle lesen. Nicht in
-- der Oberfläche — die zeigt ihn nur der Leitung — aber die Zeile selbst war
-- lesbar, und damit konnte jedes Mitglied Fremde in die Gruppe holen.
--
-- Dasselbe Muster steckt in `athletes`: Leitung und Trainer einer Gruppe sehen
-- über `group_visible_athlete()` die Sportlerzeilen ihrer Mitglieder — samt
-- `claim_code`. Mit dem Code lässt sich über `claim_athlete()` ein noch nicht
-- beanspruchter Sportler-Eintrag auf das eigene Konto ziehen. Enger als die
-- erste Lücke, aber schwerer: man wäre dann dieser Sportler.
--
-- RLS entscheidet über ZEILEN, nicht über Spalten. Der Riegel muss deshalb ein
-- Spaltenrecht sein: Wer den Code braucht, holt ihn über eine Funktion, die
-- ihre eigene Prüfung macht.

-- ---------------------------------------------------------------------------
-- 1. Lesen der Code-Spalten entziehen
-- ---------------------------------------------------------------------------
-- ⚠️ `revoke select (spalte)` allein reicht NICHT. In Postgres sind Tabellen-
-- und Spaltenrechte getrennt: ein `grant select on tabelle` deckt alle Spalten
-- ab, und ein spaltenweises revoke nimmt davon nichts weg. Beim ersten Versuch
-- las das Testkonto den Code danach unverändert weiter.
--
-- Richtig ist: das Tabellenrecht ganz entziehen und nur die erlaubten Spalten
-- einzeln wieder vergeben. Wer hier eine Spalte ergänzt, muss sie in diese
-- Listen aufnehmen — sonst ist sie für die Apps unsichtbar.
revoke select on public.groups   from authenticated, anon;
revoke select on public.athletes from authenticated, anon;

grant select (id, name, kind, created_by, note, created_at, deleted_at)
  on public.groups to authenticated;

grant select (id, name, type, notes, email, auth_user_id, created_by_coach_id,
              claim_code_used_at, created_at, last_name, discipline)
  on public.athletes to authenticated;

-- Schreiben bleibt unberührt: die bestehenden Abläufe setzen und löschen Codes
-- (Code erzeugen, Code zurückziehen). Nur das LESEN läuft ab jetzt über die
-- Funktionen unten.


-- ---------------------------------------------------------------------------
-- 2. Der Beitritts-Code einer Gruppe — nur für die Leitung
-- ---------------------------------------------------------------------------
create or replace function public.group_join_code(gid uuid)
returns text
language plpgsql stable security definer set search_path to 'public' as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  -- `manages_group` = Gründer oder Leitung. Ein Trainer der Gruppe bekommt ihn
  -- NICHT: wer neue Leute hereinlässt, ist eine Leitungsfrage.
  if not manages_group(gid) then raise exception 'Nur die Leitung sieht den Beitritts-Code'; end if;
  select join_code into c from groups where id = gid and deleted_at is null;
  return c;
end $$;

grant execute on function public.group_join_code(uuid) to authenticated;


-- ---------------------------------------------------------------------------
-- 3. Die Codes eines Sportlers — nur für den, dem der Eintrag gehört
-- ---------------------------------------------------------------------------
create or replace function public.athlete_codes(aid uuid)
returns table (claim_code text, join_code text)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  -- `user_owns_athlete` = der Sportler selbst oder der Trainer, der den Eintrag
  -- angelegt hat. Ein Gruppenleiter, der den Namen sehen darf, gehört NICHT
  -- dazu — sonst könnte er den Eintrag übernehmen.
  if not user_owns_athlete(aid) then raise exception 'Kein Zugriff auf diesen Sportler'; end if;
  return query select a.claim_code, a.join_code from athletes a where a.id = aid;
end $$;

grant execute on function public.athlete_codes(uuid) to authenticated;


-- Und dieselben Codes für ALLE eigenen Sportler auf einmal. Die Sportler-Liste
-- zeigt den Code an jeder Zeile; einzeln nachladen wären so viele Anfragen wie
-- Sportler. Eine Abfrage reicht, und sie gibt nur her, was `user_owns_athlete`
-- auch einzeln hergäbe.
create or replace function public.my_athlete_codes()
returns table (athlete_id uuid, claim_code text, join_code text)
language sql stable security definer set search_path to 'public' as $$
  select a.id, a.claim_code, a.join_code
    from athletes a
   where auth.uid() is not null
     and (a.auth_user_id = auth.uid() or a.created_by_coach_id = auth.uid())
$$;

grant execute on function public.my_athlete_codes() to authenticated;


-- ---------------------------------------------------------------------------
-- 4. Eine Leitung darf eine zweite Leitung ernennen
-- ---------------------------------------------------------------------------
-- Bisher kannte die Oberfläche nur „zu Trainer machen" und „zu Sportler
-- machen". Wer eine Gruppe abgibt oder sich vertreten lässt, brauchte dafür
-- die Datenbank. `group_members_update` erlaubt es über `manages_group`
-- ohnehin — es fehlte nur der Weg dorthin, und der steht jetzt in beiden Apps.
--
-- Hier nichts zu ändern: die Policy trägt es schon.
