-- Rückweg zu supabase/migrations/20261223_uebung_mit_daten_bleibt.sql:
-- löschen darf wieder, wem die Übung gehört, auch wenn Trainings und Ziele daran hängen.
-- An den Daten ändert das nichts.

begin;
set local lock_timeout = '5s';

drop policy if exists exercises_loeschen_nur_ohne_daten on public.exercises;
drop function if exists public.uebung_ohne_daten(uuid);

commit;
