-- Der Lehrgangsleiter sieht die Rückmeldungen seiner Gruppe. Bisher nicht.
--
-- Die Funktionen dafür stehen seit dem 29.11.2026 in der Datenbank —
-- `group_feedback_access(athlete_id)` und `group_visible_athlete(id)` — und der
-- Swift-Code verweist in `groupFeedback(_:)` sogar namentlich darauf. **Es gab
-- nur nie eine Regel, die sie aufruft.** Über Rückmeldungen entschied allein
-- `can_access_athlete`, und die Funktion kennt Gruppen nicht: eigenes Konto,
-- selbst angelegter Sportler, Team, Co-Trainer, Admin.
--
-- Ein Lehrgangsleiter mit zwölf fremden Sportlern in der Gruppe sah von ihnen
-- also **nichts**. In Rubens Konto fiel das nie auf: er ist `is_admin()` und
-- sieht ohnehin alles. Bei jedem anderen Leiter wäre die Gruppenansicht leer
-- geblieben — und die neue Übersichtsseite wäre es auch.
--
-- `group_members.share` steuert es, wie vorgesehen (`group_members_share_check`
-- erlaubt genau drei Werte):
--
--   'feedback'  (Vorgabe)  Leitung und Trainer lesen die Rückmeldungen.
--   'voll'                 Dasselbe; der Platzhalter für „alles freigeben".
--   'none'                 Niemand in der Gruppe liest mit.
--
-- Ausdrücklich NICHT freigegeben: Trainings, Wettkämpfe, Ziele, Programme.
-- Eine Gruppe ist ein Lehrgang, keine Übernahme des Sportlers.

-- Mein erster Entwurf legte dafür eine zweite, inhaltsgleiche Funktion an.
-- Die ist wieder weg — zwei Quellen für dieselbe Regel sind eine zu viel.
-- Erst die Regeln lösen, dann die Funktion: sonst hängt sie noch daran.
drop policy if exists feedback_group_select on public.feedback_entries;
drop policy if exists feedback_group_insert on public.feedback_entries;
drop policy if exists feedback_group_update on public.feedback_entries;
drop policy if exists feedback_group_delete on public.feedback_entries;
drop function if exists public.group_may_read_feedback(uuid);

-- ---------------------------------------------------------------- Lesen
-- Permissive Regel: sie ODER-t sich mit `feedback_select`.
create policy feedback_group_select on public.feedback_entries
  for select to authenticated
  using (public.group_feedback_access(athlete_id));

-- -------------------------------------------------------------- Schreiben
-- Eine Leitung soll im Lehrgang Rückmeldungen geben können, sonst ist die
-- Gruppe ein Schaufenster. Ändern und Löschen bleibt aber auf die EIGENEN
-- Einträge begrenzt: die Notizen des Heimtrainers gehören ihm.
create policy feedback_group_insert on public.feedback_entries
  for insert to authenticated
  with check (public.group_feedback_access(athlete_id) and created_by = auth.uid());

create policy feedback_group_update on public.feedback_entries
  for update to authenticated
  using      (public.group_feedback_access(athlete_id) and created_by = auth.uid())
  with check (public.group_feedback_access(athlete_id) and created_by = auth.uid());

create policy feedback_group_delete on public.feedback_entries
  for delete to authenticated
  using (public.group_feedback_access(athlete_id) and created_by = auth.uid());

-- ---------------------------------------------------------------- Namen
-- Ohne Namen steht in der Übersicht „—" statt eines Menschen. Nahe läge
-- `group_visible_athlete(id)` als Regel auf `athletes` — genau dafür wurde die
-- Funktion geschrieben. Noch nicht: in der Zeile stehen `claim_code` und
-- `join_code`, und solange die Spaltenrechte nicht eng sind
-- (20261211_code_spalten_schuetzen.sql wartet auf das Ausrollen beider Apps),
-- könnte eine Leitung damit das Sportlerprofil eines Mitglieds übernehmen.
-- Bis dahin: eine Funktion, die nur Namen herausgibt.
create or replace function public.group_member_names(gid uuid)
returns table (athlete_id uuid, vorname text, nachname text, rolle text, mit_konto boolean)
language sql
stable
security definer
set search_path to 'public'
as $$
  select a.id, a.name, coalesce(a.last_name, ''), m.role, a.auth_user_id is not null
    from group_members m
    join athletes a on a.id = m.athlete_id
   where m.group_id = gid
     and public.leads_group(gid)
   order by a.name, a.last_name
$$;

-- Funktionen haben per Vorgabe EXECUTE fuer PUBLIC. Anonym antwortet sie zwar
-- leer (leads_group ist dann falsch), aber was nur die Leitung angeht, soll
-- auch nur fuer Angemeldete aufrufbar sein.
revoke execute on function public.group_member_names(uuid) from public, anon;
grant  execute on function public.group_member_names(uuid) to authenticated;
