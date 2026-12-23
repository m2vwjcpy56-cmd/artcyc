-- „Endgültig löschen“ im Papierkorb nimmt keine Trainings und Ziele mehr mit.
--
-- Vorher: auf sessions.exercise_id und goals.exercise_id liegt CASCADE. Wer eine Übung im
-- Papierkorb endgültig löschte, verlor damit alle ihre Trainings und Ziele, ohne ein Wort.
-- Nachher: solange etwas an ihr hängt, lässt sich die Übung nicht endgültig löschen. Dieselbe
-- Regel wie in der nächtlichen Leerung (purge_soft_deleted).
--
-- Die neuen Fassungen beider Apps sehen vorher selbst nach und sagen es dazu. Diese Regel
-- schützt auch die alten Fassungen und den Fall, dass jemand Trainings nicht sehen darf, die an
-- seiner Übung hängen. Eine alte App bekommt null gelöschte Zeilen: die Übung bleibt im Papierkorb.
--
-- Nur direktes Löschen durch angemeldete Nutzer ist betroffen. Löscht jemand sein Konto, gehen
-- die Übungen wie bisher mit: Fremdschlüssel und die Funktionen des Servers fragen keine Regel.
-- Rückweg: docs/rueckweg/20261223_uebung_mit_daten_bleibt.sql

begin;
set local lock_timeout = '5s';

create or replace function public.uebung_ohne_daten(p_uebung uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $function$
  select not exists (select 1 from sessions s where s.exercise_id = p_uebung)
     and not exists (select 1 from goals    g where g.exercise_id = p_uebung)
$function$;

revoke all on function public.uebung_ohne_daten(uuid) from public, anon;
grant execute on function public.uebung_ohne_daten(uuid) to authenticated;

drop policy if exists exercises_loeschen_nur_ohne_daten on public.exercises;
create policy exercises_loeschen_nur_ohne_daten on public.exercises
  as restrictive for delete to authenticated
  using (public.uebung_ohne_daten(id));

commit;
