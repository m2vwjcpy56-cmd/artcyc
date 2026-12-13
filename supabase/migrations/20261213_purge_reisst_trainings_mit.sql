-- Der nächtliche Papierkorb-Purge hat Trainings mitgerissen, die niemand gelöscht hat.
--
-- `purge_soft_deleted()` löscht eine Übung 30 Tage nach dem Soft-Delete HART. Auf
-- `sessions.exercise_id` und `goals.exercise_id` liegt aber CASCADE — und CASCADE fragt
-- nicht nach `deleted_at`. Also verschwanden mit der Übung ALLE ihre Trainings und Ziele,
-- auch die, die nie im Papierkorb standen. Still, endgültig, jede Nacht um 3:17.
--
-- Nachgewiesen in einer zurückgerollten Transaktion: Übung mit `deleted_at` vor 31 Tagen,
-- zwei lebende Trainings daran, `purge_soft_deleted()` aufgerufen → 0 Trainings übrig.
--
-- Zwei Änderungen:
--
-- 1. REIHENFOLGE. `goals` wurde nach `exercises` geräumt. Damit der Riegel unten sofort
--    greift und nicht erst in der nächsten Nacht, kommen Trainings und Ziele zuerst.
--
-- 2. RIEGEL. Eine Übung wird nur noch endgültig gelöscht, wenn nichts mehr an ihr hängt.
--    Hängt noch etwas dran, bleibt sie stehen — unsichtbar für den Nutzer (`deleted_at`
--    ist gesetzt), aber die Daten bleiben. Lieber eine Karteileiche in der Tabelle als
--    ein verlorenes Training.
--
-- Die anderen Beziehungen sind in Ordnung und bleiben: `feedback_entries.group_id` und
-- `competitions.program_id` stehen auf SET NULL, `group_members`/`group_invites` auf
-- CASCADE — da ist das Mitlöschen gewollt.
--
-- Offen und bewusst NICHT hier entschieden: ob das Löschen einer Übung ihre Trainings
-- mit in den Papierkorb nehmen soll. Das wäre der saubere Weg, damit gelöschte Übungen
-- irgendwann auch verschwinden. Es ändert aber sichtbares Verhalten in beiden Apps und
-- gehört deshalb Ruben vorgelegt, nicht nebenbei gemacht.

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
