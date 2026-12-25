-- Rückweg zu supabase/migrations/20261225_trainer_entfernen.sql: nimmt den Auslöser weg.
-- Schon entfernte Trainer bekommen dadurch keinen Zugriff zurück.
-- ⚠️ Danach behält ein am iPhone entfernter Haupttrainer wieder seinen Zugriff.
begin;
set local lock_timeout = '5s';

drop trigger if exists trg_trainer_entfernt_nachziehen on public.athlete_coaches;
drop function if exists public.trainer_entfernt_nachziehen();

commit;
