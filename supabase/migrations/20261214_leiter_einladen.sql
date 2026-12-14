-- Lehrgangsleiter einladen können (14.12.2026)
--
-- Die Gruppe kennt seit jeher DREI Rollen (CHECK auf group_members.role:
-- leiter, trainer, sportler), die Einladung vergab aber nur zwei. Wer
-- „leiter" mitschickte, bekam keinen Fehler — die Rolle wurde in
-- create_group_invites still auf „sportler" zurückgesetzt. Genau so eine
-- stille Herabstufung ist das Gefährliche daran: Die Oberfläche hätte
-- „eingeladen" gemeldet, und der Eingeladene wäre als einfacher Sportler
-- angekommen, ohne dass es jemandem auffällt.
--
-- VIER Stellen, alle hier:
--   1. group_invites_role_check — der CHECK-Riegel der Tabelle selbst kannte
--                              „leiter" nicht. Beim Durchspielen aufgefallen,
--                              NACHDEM die Funktionen schon umgebaut waren:
--                              die Einladung scheiterte hart an der Tabelle.
--                              Ohne den Test wäre das erst beim ersten echten
--                              Einladen hochgekommen.
--   2. create_group_invites  — „leiter" zulassen statt verwerfen
--   3. accept_group_invite   — ein Leiter braucht so wenig ein Sportlerprofil
--                              wie ein Trainer
--   4. accept_group_invite   — Hochstufen auf „leiter" im ON CONFLICT
--
-- group_members_guard bleibt unverändert: der Trigger vergleicht die neue
-- Rolle mit der Rolle IN DER EINLADUNG (i.role = new.role), deckt „leiter"
-- also schon ab.
--
-- Rein additiv: bestehende Einladungen und Mitglieder bleiben, wie sie sind.
-- Alte Clients schicken weiter nur sportler/trainer und merken nichts.

-- 1. Der Riegel der Tabelle. Erst weiten, dann die Funktionen — sonst legt
--    create_group_invites eine Zeile an, die die Tabelle zurückweist.
--    Die erlaubten Werte stimmen jetzt mit denen von group_members überein.
alter table group_invites drop constraint if exists group_invites_role_check;
alter table group_invites add constraint group_invites_role_check
  check (role = any (array['sportler'::text, 'trainer'::text, 'leiter'::text]));

create or replace function public.create_group_invites(
  gid uuid, emails text[], invite_role text default 'sportler'::text
)
returns table(out_email text, out_token text, out_group text)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  adresse text;
  sauber  text;
  gname   text;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if not manages_group(gid) then raise exception 'Nur die Leitung darf einladen'; end if;
  -- „leiter" ist neu (14.12.2026). Nur die Leitung kommt überhaupt bis
  -- hierher (manages_group oben), eine Leitung darf also eine weitere
  -- Leitung dazuholen — bei einem Lehrgang mit mehreren Verantwortlichen
  -- ist genau das der Normalfall.
  if invite_role not in ('sportler', 'trainer', 'leiter') then invite_role := 'sportler'; end if;

  select g.name into gname from groups g where g.id = gid and g.deleted_at is null;
  if gname is null then raise exception 'Gruppe nicht gefunden'; end if;

  foreach adresse in array emails loop
    sauber := lower(btrim(coalesce(adresse, '')));
    continue when sauber = '' or sauber !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';

    return query
      with neu as (
        insert into group_invites (group_id, email, role, token, invited_by)
        values (gid, sauber, invite_role,
                -- Zwei UUIDs statt pgcrypto: `gen_random_bytes` liegt in der
                -- Erweiterung `extensions` und damit NICHT im search_path dieser
                -- Funktion (beim ersten Aufruf sofort aufgefallen). `gen_random_uuid`
                -- ist in Postgres eingebaut und braucht kein Schema.
                replace(gen_random_uuid()::text, '-', '') ||
                replace(gen_random_uuid()::text, '-', ''),
                auth.uid())
        on conflict (group_id, lower(email)) where accepted_at is null and revoked_at is null
        do update set expires_at = now() + interval '14 days',
                      role       = excluded.role,
                      invited_by = excluded.invited_by
        returning group_invites.email as e, group_invites.token as t
      )
      select neu.e, neu.t, gname from neu;
  end loop;
end $function$;

create or replace function public.accept_group_invite(
  tok text, chosen_athlete uuid default null::uuid
)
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
  -- Eine Leitung braucht so wenig ein Sportlerprofil wie ein Trainer: sie
  -- betreut die Gruppe, sie turnt nicht darin. Vorher stand hier
  -- `r.role <> 'trainer'`, womit eine Leiter-Einladung an „Kein
  -- Sportlerprofil gewaehlt" gescheitert wäre.
  elsif r.role not in ('trainer', 'leiter') then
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
    -- „leiter" steht seit 14.12.2026 ganz oben: eine Leiter-Einladung stuft
    -- auch ein bestehendes Mitglied hoch. Ohne diese Zeile wäre ein
    -- vorhandener Sportler nach Annahme stiller Sportler geblieben — genau
    -- der Fehler, den die beiden Zeilen darunter schon einmal behoben haben.
    role = case
             when excluded.role      = 'leiter'  then 'leiter'
             when group_members.role = 'leiter'  then 'leiter'
             when excluded.role      = 'trainer' then 'trainer'
             else group_members.role
           end;

  return r.group_id;
end $function$;
