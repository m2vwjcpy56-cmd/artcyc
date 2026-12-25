-- „Trainer entfernen“ nimmt dem Trainer wirklich den Zugriff.
--
-- Vorher: Der Haupttrainer steht doppelt, in athlete_coaches und in athletes.created_by_coach_id.
-- Das iPhone löscht nur die Zeile in athlete_coaches. Der Trainer sah danach weiter Trainings,
-- Wettkämpfe und Feedback, konnte sie ändern, sich selbst wieder eintragen und den Sportler löschen,
-- während beim Sportler „entfernt“ stand. Das Web räumt beides, aber in zwei Schritten.
-- Nachher: Ein Auslöser zieht die zweite Stelle im selben Zug nach, für jede App-Fassung.
--
-- Nur bei Sportlern mit eigenem Konto. Ohne Konto ist created_by_coach_id der einzige Besitzer; der
-- Eintrag gehörte sonst niemandem mehr.
--
-- Reihenfolge: nach 20261225_sportler_code_ohne_verlust.sql. Ein Profil ohne Haupttrainer fiele sonst
-- unter das alte Löschen beim Einlösen eines Codes.
-- Rückweg: docs/rueckweg/20261225_trainer_entfernen.sql

begin;
set local lock_timeout = '5s';

do $do$
begin
  if to_regprocedure('public.sportlerprofil_eintraege(uuid)') is null then
    raise exception 'Zuerst 20261225_sportler_code_ohne_verlust.sql einspielen';
  end if;
end $do$;

create or replace function public.trainer_entfernt_nachziehen()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  update athletes set created_by_coach_id = null
   where id = old.athlete_id and created_by_coach_id = old.coach_id and auth_user_id is not null;
  return null;
end $function$;
revoke all on function public.trainer_entfernt_nachziehen() from public, anon, authenticated;

drop trigger if exists trg_trainer_entfernt_nachziehen on public.athlete_coaches;
create trigger trg_trainer_entfernt_nachziehen
  after delete on public.athlete_coaches
  for each row execute function public.trainer_entfernt_nachziehen();

commit;
