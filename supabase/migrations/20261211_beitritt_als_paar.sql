-- =====================================================================
-- Beitritt zu einer Gruppe: auch als Zweier-Paar
-- =====================================================================
--
-- Bis hierher durfte man einer Gruppe nur unter einem Sportler-Eintrag
-- beitreten, der am eigenen Konto hängt (`athletes.auth_user_id =
-- auth.uid()`). Ein Zweier ist in dieser App aber kein Konto, sondern eine
-- `athletes`-Zeile mit `type = 'team'` — niemandes Konto hängt daran.
-- Folge: ein Paar konnte einem Lehrgang gar nicht beitreten, und in der
-- Auswahl beim Annehmen einer Einladung tauchte es nicht auf.
-- Ruben am 11.12.2026, am Gerät: „wieso taucht mein Test-Sportler nicht auf.
-- Du musst das ganze auch für 2er-Paare denken."
--
-- Neue Regel, an einer Stelle: `beitritts_profil(id)`. Erlaubt ist
--   1. der eigene Sportler-Eintrag,
--   2. ein Team/Paar, in dem der eigene Eintrag Mitglied ist,
--   3. ein Team/Paar, das man selbst angelegt hat.
--
-- Nummer 3 ist bewusst dabei: ein Trainer, der das Paar in der App angelegt
-- hat, bringt es zum Lehrgang mit. Er belegt damit seinen EINEN Platz in der
-- Gruppe (`group_members` ist je Konto eindeutig) — er kann also nicht
-- stillschweigend eine ganze Riege einschleusen.
--
-- Einzelne SPORTLER, die man als Trainer betreut, bleiben ausgeschlossen.
-- In der Gruppe erscheint man selbst oder das Paar, zu dem man gehört —
-- nicht jemand, dessen Daten man nur verwaltet.
-- =====================================================================

create or replace function public.beitritts_profil(p_athlete uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select exists (
    select 1 from athletes a
     where a.id = p_athlete
       and (
            a.auth_user_id = auth.uid()
         or (a.type = 'team' and (
                 a.created_by_coach_id = auth.uid()
              or exists (select 1
                           from team_members t
                           join athletes eigen on eigen.id = t.athlete_id
                          where t.team_id = a.id
                            and eigen.auth_user_id = auth.uid())
            ))
       )
  );
$$;

revoke execute on function public.beitritts_profil(uuid) from public, anon;
grant execute on function public.beitritts_profil(uuid) to authenticated;

-- ── Einladung annehmen ────────────────────────────────────────────────
create or replace function public.accept_group_invite(tok text, chosen_athlete uuid default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare r record;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;

  select i.*, g.deleted_at into r
    from group_invites i join groups g on g.id = i.group_id
   where i.token = tok for update;

  if not found                   then raise exception 'Einladung unbekannt'; end if;
  if r.deleted_at is not null    then raise exception 'Die Gruppe gibt es nicht mehr'; end if;
  if r.revoked_at is not null    then raise exception 'Einladung zurueckgezogen'; end if;
  if r.accepted_at is not null   then raise exception 'Einladung schon angenommen'; end if;
  if r.expires_at < now()        then raise exception 'Einladung abgelaufen'; end if;

  if chosen_athlete is not null then
    if not beitritts_profil(chosen_athlete) then
      raise exception 'Das Sportlerprofil gehoert nicht zu diesem Konto';
    end if;
  elsif r.role <> 'trainer' then
    raise exception 'Kein Sportlerprofil gewaehlt';
  end if;

  -- ZUERST die Einladung abhaken, DANN das Mitglied schreiben. Der Schutz-
  -- Trigger `group_members_guard` laesst eine Rollenaenderung nur durch, wenn er
  -- die soeben angenommene Einladung schon sieht — und das geht nur in dieser
  -- Reihenfolge. (Andersherum scheiterte die Annahme mit „Nur die eigene
  -- Freigabe darf geaendert werden", beim Durchspielen aufgefallen.)
  update group_invites
     set accepted_at = now(), accepted_by = auth.uid()
   where id = r.id;

  insert into group_members (group_id, user_id, athlete_id, role, share, added_by)
  values (r.group_id, auth.uid(), chosen_athlete, r.role, 'feedback', r.invited_by)
  on conflict (group_id, user_id) where user_id is not null
  do update set
    athlete_id = coalesce(excluded.athlete_id, group_members.athlete_id),
    -- Hochstufen ja, herunterstufen nie. Wer schon Mitglied ist und eine
    -- Trainer-Einladung annimmt, blieb sonst stiller Sportler, obwohl die
    -- Seite „du bist jetzt dabei" sagte (beim Durchspielen aufgefallen).
    -- Umgekehrt darf eine Sportler-Einladung aus einer Leitung kein
    -- einfaches Mitglied machen.
    role = case
             when group_members.role = 'leiter'  then 'leiter'
             when excluded.role      = 'trainer' then 'trainer'
             else group_members.role
           end;

  return r.group_id;
end $function$;

-- ── Beitritt per Code ─────────────────────────────────────────────────
create or replace function public.join_group(input_code text, chosen_athlete uuid default null)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
declare gid uuid; mein_athlet uuid; fehlversuche int;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;

  delete from claim_code_attempts where attempted_at < now() - interval '1 hour';
  select count(*) into fehlversuche from claim_code_attempts
   where user_id = auth.uid() and attempted_at > now() - interval '1 hour';
  if fehlversuche >= 10 then
    raise exception 'Zu viele falsche Versuche. Warte eine Stunde.';
  end if;

  select id into gid from groups
   where join_code = upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'))
     and deleted_at is null
   limit 1;
  if gid is null then
    insert into claim_code_attempts (user_id, attempted_at) values (auth.uid(), now());
    raise exception 'Code unbekannt';
  end if;

  if chosen_athlete is not null then
    if not beitritts_profil(chosen_athlete) then
      raise exception 'Das Sportlerprofil gehoert nicht zu diesem Konto';
    end if;
    mein_athlet := chosen_athlete;
  else
    -- Altlast-Pfad für Clients, die den Parameter noch nicht schicken: das
    -- älteste eigene Profil, damit die Wahl wenigstens reproduzierbar ist.
    select id into mein_athlet from athletes
     where auth_user_id = auth.uid() order by created_at nulls last, id limit 1;
  end if;

  insert into group_members (group_id, user_id, athlete_id, role, share, added_by)
  values (gid, auth.uid(), mein_athlet, 'sportler', 'feedback', auth.uid())
  on conflict (group_id, user_id) where user_id is not null
  do update set athlete_id = coalesce(excluded.athlete_id, group_members.athlete_id);

  return gid;
end $function$;
