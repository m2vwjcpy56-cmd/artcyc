-- Einen Übungsnamen auf einmal zuordnen (14.12.2026)
--
-- Gegenstück zu suggest_exercise_for_name: dort werden Kandidaten vorgelegt,
-- hier wird die Entscheidung des Trainers geschrieben.
--
-- Warum über den NAMEN und nicht Eintrag für Eintrag: „Drehsprung" steht
-- unter 53 Rückmeldungen. Einzeln wären das 53 Entscheidungen für dieselbe
-- Frage. Über den Namen sind es 67 Entscheidungen für 173 Einträge — und
-- „Drehsprung" allein räumt 53 davon ab.
--
-- Zwei Ziele, je nachdem wie genau die Antwort ist:
--   ziel_code mit art='uci'  → exercise_code, die genaue Reglement-Nummer
--   ziel_code mit art='base' → base_code, die Grundübung („Drehsprung")
-- Das zweite ist die ehrliche Antwort, wenn die Variante nicht feststeht.
-- Lieber „irgendein Drehsprung" als eine erfundene Nummer.
--
-- ⚠️ Der Zugriff läuft über `can_access_athlete(athlete_id)` — dieselbe
-- Bedingung, die die Policy `feedback_write` für jedes Ändern einer
-- Rückmeldung verlangt. Also genau die Zeilen, die der Aufrufer auch von Hand
-- bearbeiten dürfte, keine einzige mehr.
--
-- NICHT `created_by = auth.uid()`: Beim Durchspielen kam dabei null heraus.
-- Grund: Die 170 importierten Rückmeldungen haben GAR KEINEN Urheber
-- (created_by ist null), nur drei über die App erfasste haben einen. Ein
-- Filter auf den Urheber hätte also ausgerechnet die Einträge übersprungen,
-- für die das Werkzeug gebaut ist.

create or replace function public.assign_exercise_to_name(
  der_name  text,
  art       text,
  ziel_code text
)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  sauber   text;
  getroffen integer;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;

  sauber := lower(btrim(coalesce(der_name, '')));
  if sauber = '' then raise exception 'Kein Name angegeben'; end if;
  if art not in ('uci', 'base') then raise exception 'Unbekannte Art: %', art; end if;

  -- Das Ziel muss es geben. Ein Tippfehler hier wäre genau der Fehler, den
  -- die ganze Übung beseitigen soll.
  if art = 'uci' then
    if not exists (select 1 from uci_exercises u where u.code = ziel_code) then
      raise exception 'Übungsnummer % steht nicht im Reglement', ziel_code;
    end if;
    update feedback_entries
       set exercise_code = ziel_code
     where lower(btrim(exercise_name)) = sauber
       and deleted_at is null
       and can_access_athlete(athlete_id)
       and (exercise_code is null or btrim(exercise_code) = '');
  else
    if not exists (select 1 from base_exercises b where b.code = ziel_code) then
      raise exception 'Grundübung % gibt es nicht', ziel_code;
    end if;
    update feedback_entries
       set base_code = ziel_code
     where lower(btrim(exercise_name)) = sauber
       and deleted_at is null
       and can_access_athlete(athlete_id)
       and base_code is null;
  end if;

  get diagnostics getroffen = row_count;
  return getroffen;
end $function$;

revoke all on function public.assign_exercise_to_name(text, text, text) from public, anon;
grant execute on function public.assign_exercise_to_name(text, text, text) to authenticated;

comment on function public.assign_exercise_to_name(text, text, text) is
  'Ordnet alle EIGENEN Rückmeldungen mit diesem Übungsnamen einer Reglement-Nummer oder Grundübung zu. Überschreibt nie eine vorhandene Zuordnung.';

-- Welche Namen noch offen sind, nach Häufigkeit. Die Liste, die der Trainer
-- abarbeitet.
create or replace function public.open_exercise_names()
returns table (name text, anzahl bigint, letzter date)
language sql
stable
security definer
set search_path to 'public'
as $function$
  select f.exercise_name,
         count(*),
         max(f.given_on)
    from feedback_entries f
   where f.deleted_at is null
     and can_access_athlete(f.athlete_id)
     and f.exercise_name is not null
     and btrim(f.exercise_name) <> ''
     and f.exercise_ref is null
     and (f.exercise_code is null or btrim(f.exercise_code) = '')
     and f.base_code is null
   group by f.exercise_name
   order by count(*) desc, f.exercise_name;
$function$;

revoke all on function public.open_exercise_names() from public, anon;
grant execute on function public.open_exercise_names() to authenticated;

comment on function public.open_exercise_names() is
  'Übungsnamen aus eigenen Rückmeldungen, die noch keiner Übung zugeordnet sind — nach Häufigkeit.';
