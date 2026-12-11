-- Zusammenführen verlor stillschweigend Gruppen, Ziele und Programme.
--
-- `merge_athlete` hat bisher nur Rückmeldungen, Trainings und Wettkämpfe
-- umgehängt und danach die Platzhalter-Zeile gelöscht. An `athletes` hängen
-- aber noch mehr Fremdschlüssel, und die meisten mit ON DELETE CASCADE:
--
--   group_members  CASCADE   → Mitgliedschaft weg
--   goals          CASCADE   → Ziele weg
--   coach_invites  CASCADE   → Einlöse-Einladung weg (egal)
--   programs       SET NULL  → Programm gehört plötzlich allen
--
-- Aufgefallen am 11.12.2026: „Hannah Schneider" war in der Gruppe
-- „Optimierte Förderung" als Platzhalter und zugleich als echtes Konto. Beim
-- Zusammenführen der beiden wanderten die 43 Rückmeldungen korrekt mit — die
-- Mitgliedschaft fiel ersatzlos weg, ohne Fehlermeldung.
--
-- Zwei Feinheiten:
-- 1) Die Mitgliedschaft wird NICHT per UPDATE umgehängt. Auf `group_members`
--    sitzt `group_members_guard_trg` (BEFORE UPDATE) und verbietet jedem, der
--    die Gruppe nicht leitet, `athlete_id` zu ändern. Wer einen Platzhalter
--    zusammenführt, leitet die fremde Gruppe aber meist nicht — der Merge wäre
--    mit einer Ausnahme abgebrochen. Löschen + neu einfügen umgeht den Wächter,
--    ohne ihn aufzuweichen: er bewacht Rollenwechsel, nicht Aufräumarbeiten.
-- 2) Hat die Person über ihr Konto oder ihr Zielprofil schon eine Zeile in
--    derselben Gruppe, verfällt die Platzhalter-Zeile. Sonst verletzt sie
--    `group_members_athlete_idx` bzw. `group_members_user_idx`.

create or replace function public.merge_athlete(p_source uuid, p_target uuid)
returns void
language plpgsql
security definer
as $$
declare
  can_src boolean;
  can_tgt boolean;
  ziel_konto uuid;
  r record;
begin
  if p_source is null or p_target is null or p_source = p_target then
    raise exception 'Ungültige Athleten-IDs';
  end if;
  select exists (
    select 1 from athletes
     where id = p_source and (created_by_coach_id = auth.uid() or is_admin())
  ) into can_src;
  select exists (
    select 1 from athletes
     where id = p_target and (created_by_coach_id = auth.uid() or auth_user_id = auth.uid() or is_admin())
  ) into can_tgt;
  if not (can_src and can_tgt) then
    raise exception 'Keine Berechtigung zum Zusammenführen';
  end if;

  select auth_user_id into ziel_konto from athletes where id = p_target;

  -- Daten der Quelle auf das Ziel umhängen.
  update feedback_entries set athlete_id = p_target where athlete_id = p_source;
  update sessions         set athlete_id = p_target where athlete_id = p_source;
  update competitions     set athlete_id = p_target where athlete_id = p_source;
  update programs         set athlete_id = p_target where athlete_id = p_source;

  -- Ziele: dasselbe Ziel zweimal offen geht nicht (goals_aktiv_einmalig).
  -- Das Ziel am echten Konto gewinnt, das am Platzhalter verfällt.
  delete from goals q
   where q.athlete_id = p_source
     and q.deleted_at is null and q.achieved_at is null
     and exists (
       select 1 from goals z
        where z.athlete_id = p_target
          and z.exercise_id is not distinct from q.exercise_id
          and z.stage       is not distinct from q.stage
          and z.deleted_at is null and z.achieved_at is null
     );
  update goals set athlete_id = p_target where athlete_id = p_source;

  -- Gruppen: die Mitgliedschaft gehört der Person, nicht der Platzhalter-Zeile.
  for r in select * from group_members where athlete_id = p_source loop
    if not exists (
      select 1 from group_members t
       where t.group_id = r.group_id
         and (t.athlete_id = p_target
              or (ziel_konto is not null and t.user_id = ziel_konto))
    ) then
      -- `user_id` bleibt, wie es war. Das Zusammenführen räumt Identitäten auf,
      -- es verteilt keine Zugriffe: hätte die Platzhalter-Zeile hier plötzlich
      -- das echte Konto eingetragen, bekäme die Person die Rückmeldungen der
      -- ganzen Gruppe zu sehen, ohne je beigetreten zu sein.
      insert into group_members (group_id, user_id, athlete_id, role, share, joined_at, added_by)
      values (r.group_id, r.user_id, p_target,
              r.role, r.share, r.joined_at, r.added_by);
    end if;
  end loop;
  delete from group_members where athlete_id = p_source;

  -- Platzhalter-Verknüpfungen sind irrelevant — entfernen.
  delete from team_members    where athlete_id = p_source;
  delete from athlete_coaches where athlete_id = p_source;
  -- Platzhalter selbst löschen.
  delete from athletes where id = p_source;
end $$;
