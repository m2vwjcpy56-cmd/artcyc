-- Gelöschte Block-Läufe werden nach 30 Tagen endgültig entfernt.
--
-- Vorher: beide Apps löschen einen Lauf nur weich (deleted_at). Der nächtliche Purge kannte
-- `block_runs` nicht, gelöschte Läufe blieben für immer in der Tabelle, obwohl der Papierkorb
-- „nach 30 Tagen endgültig entfernt“ verspricht.
-- Nachher: sie gehen wie alles andere, nach ihren Versuchen. Sonst ändert sich nichts;
-- gelöschte Gruppen räumt die Funktion schon heute.
--
-- Erst einspielen, wenn beide Apps gelöschte Läufe im Papierkorb zeigen: vorher könnte sie
-- niemand mehr zurückholen. Rückweg: docs/rueckweg/20261223_papierkorb_bloecke.sql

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

  -- Ein Block-Lauf erst nach seinen Versuchen, und nur, wenn kein lebender mehr daran hängt:
  -- der Verweis stünde sonst auf NULL, und der Versuch zählte plötzlich als eigenes Training.
  delete from block_runs b
   where b.deleted_at is not null
     and b.deleted_at < now() - interval '30 days'
     and not exists (select 1 from sessions s where s.block_run_id = b.id);

  delete from groups           where deleted_at is not null and deleted_at < now() - interval '30 days';
end $function$;

commit;
