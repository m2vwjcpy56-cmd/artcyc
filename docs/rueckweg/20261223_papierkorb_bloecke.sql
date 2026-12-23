-- Rückweg zu supabase/migrations/20261223_papierkorb_bloecke.sql:
-- die Funktion, wie sie am 23.12.2026 live stand (= 20261213_purge_reisst_trainings_mit.sql).
-- Bereits endgültig entfernte Läufe kommen dadurch nicht zurück.

begin;
set local lock_timeout = '5s';

create or replace function public.purge_soft_deleted()
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  -- Erst alles, was an einer Übung hängt — sonst greift der Riegel unten einen Tag zu spät.
  delete from sessions         where deleted_at is not null and deleted_at < now() - interval '30 days';
  delete from goals            where deleted_at is not null and deleted_at < now() - interval '30 days';
  delete from competitions     where deleted_at is not null and deleted_at < now() - interval '30 days';
  delete from programs         where deleted_at is not null and deleted_at < now() - interval '30 days';
  delete from feedback_entries where deleted_at is not null and deleted_at < now() - interval '30 days';

  -- Übungen nur, wenn nichts mehr daran hängt. CASCADE würde sonst Zeilen mitnehmen,
  -- die nie gelöscht wurden.
  delete from exercises e
   where e.deleted_at is not null
     and e.deleted_at < now() - interval '30 days'
     and not exists (select 1 from sessions s where s.exercise_id = e.id)
     and not exists (select 1 from goals   g where g.exercise_id = e.id);

  delete from groups           where deleted_at is not null and deleted_at < now() - interval '30 days';
end $function$;

commit;
