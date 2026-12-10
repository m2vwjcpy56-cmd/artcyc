-- Einladungen in eine Gruppe per E-Mail (10.12.2026)
--
-- Bis hierher gab es nur den Beitritts-Code: sechs Zeichen, die für die ganze
-- Gruppe gelten und nie verfallen. Das ist richtig, wenn fünfzehn Leute im
-- selben Raum sitzen — aber nicht, um jemanden gezielt dazuzuholen.
--
-- Eine Einladung ist an eine Adresse gerichtet, trägt einen eigenen Token und
-- ist genau einmal einlösbar. Angenommen werden darf sie aber mit JEDEM Konto:
-- wer sich unter einer anderen Adresse angemeldet hat, soll nicht ausgesperrt
-- sein. Der Token ist die Berechtigung, nicht die Adresse.

create table if not exists public.group_invites (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  email       text not null,
  -- Die Rolle steht schon bei der Einladung fest: ein Co-Trainer soll nicht
  -- erst als Sportler ankommen und dann hochgestuft werden müssen.
  role        text not null default 'sportler' check (role in ('sportler', 'trainer')),
  token       text not null unique,
  invited_by  uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default (now() + interval '14 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at  timestamptz
);

-- Eine Adresse kann in derselben Gruppe nur EINE offene Einladung haben.
-- Angenommene und zurückgezogene zählen nicht mit: wer rausgeflogen ist, darf
-- neu eingeladen werden.
create unique index if not exists group_invites_offen
  on public.group_invites (group_id, lower(email))
  where accepted_at is null and revoked_at is null;

create index if not exists group_invites_group on public.group_invites (group_id);

alter table public.group_invites enable row level security;

-- Lesen und Pflegen: nur die Leitung der Gruppe. Der Eingeladene braucht keinen
-- Tabellenzugriff — er kommt über group_invite_info() an das, was er sehen darf,
-- und zwar nur mit dem Token in der Hand.
drop policy if exists group_invites_select on public.group_invites;
create policy group_invites_select on public.group_invites
  for select using (manages_group(group_id));

drop policy if exists group_invites_insert on public.group_invites;
create policy group_invites_insert on public.group_invites
  for insert with check (manages_group(group_id));

drop policy if exists group_invites_update on public.group_invites;
create policy group_invites_update on public.group_invites
  for update using (manages_group(group_id)) with check (manages_group(group_id));

drop policy if exists group_invites_delete on public.group_invites;
create policy group_invites_delete on public.group_invites
  for delete using (manages_group(group_id));


-- ---------------------------------------------------------------------------
-- Anlegen: mehrere Adressen auf einmal.
--
-- Gibt je Adresse Token und Gruppennamen zurück — die Edge-Function baut daraus
-- die Mails. Adressen, die schon eine offene Einladung haben, bekommen ihre
-- bestehende Zeile zurück (mit neuer Frist), statt an der Eindeutigkeit zu
-- scheitern: zweimal einladen soll "nochmal schicken" heißen, nicht "Fehler".
-- ---------------------------------------------------------------------------
create or replace function public.create_group_invites(
  gid uuid, emails text[], invite_role text default 'sportler'
) returns table (out_email text, out_token text, out_group text)
language plpgsql security definer set search_path to 'public' as $$
declare
  adresse text;
  sauber  text;
  gname   text;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if not manages_group(gid) then raise exception 'Nur die Leitung darf einladen'; end if;
  if invite_role not in ('sportler', 'trainer') then invite_role := 'sportler'; end if;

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
end $$;


-- ---------------------------------------------------------------------------
-- Was der Eingeladene sehen darf, bevor er angenommen hat.
--
-- Ohne RLS, weil er die Zeile sonst nicht lesen könnte — und ohne Anmeldung
-- aufrufbar, weil die Annahme-Seite schon etwas anzeigen soll, bevor man sich
-- anmeldet. Herausgegeben wird nur, was auf dieser Seite stehen muss; die
-- Mitgliederliste der Gruppe bleibt verschlossen.
-- ---------------------------------------------------------------------------
create or replace function public.group_invite_info(tok text)
returns table (
  out_group text, out_email text, out_role text,
  out_inviter text, out_status text
)
language plpgsql security definer set search_path to 'public' as $$
declare r record;
begin
  select i.email as i_email, i.role as i_role, i.revoked_at, i.accepted_at, i.expires_at,
         g.name as gname, g.deleted_at,
         coalesce(p.display_name, '') as einlader
    into r
    from group_invites i
    join groups g on g.id = i.group_id
    left join profiles p on p.id = i.invited_by
   where i.token = tok;

  if not found then
    return query select null::text, null::text, null::text, null::text, 'unbekannt'::text;
    return;
  end if;

  return query select
    r.gname::text, r.i_email::text, r.i_role::text, r.einlader::text,
    (case
      when r.deleted_at is not null then 'geloescht'
      when r.revoked_at is not null then 'zurueckgezogen'
      when r.accepted_at is not null then 'angenommen'
      when r.expires_at < now()      then 'abgelaufen'
      else 'offen'
    end)::text;
end $$;

-- Die Annahme-Seite muss den Namen der Gruppe zeigen koennen, bevor sich
-- jemand anmeldet. Nur diese eine Funktion, nicht die Tabelle.
grant execute on function public.group_invite_info(text) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- Annehmen.
--
-- `chosen_athlete` ist das Sportlerprofil, unter dem die Person in der Gruppe
-- erscheint. Es MUSS ihr selbst gehören — sonst könnte jemand mit einem Token
-- ein fremdes Profil in eine Gruppe schieben und dort dessen Rückmeldungen
-- mitlesen. Für die Rolle 'trainer' darf es fehlen: ein Co-Trainer turnt nicht.
-- ---------------------------------------------------------------------------
create or replace function public.accept_group_invite(tok text, chosen_athlete uuid default null)
returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare r record; gehoert boolean;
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
    select exists (select 1 from athletes a
                    where a.id = chosen_athlete and a.auth_user_id = auth.uid())
      into gehoert;
    if not gehoert then raise exception 'Das Sportlerprofil gehoert nicht zu diesem Konto'; end if;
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
end $$;


-- ---------------------------------------------------------------------------
-- Beitritt per Code — mit derselben Profilwahl.
--
-- Vorher stand hier `select id into mein_athlet from athletes
-- where auth_user_id = auth.uid() limit 1`: ohne Sortierung, also ein
-- beliebiges der eigenen Profile. Wer keins hatte, wurde stilles Mitglied ohne
-- Profil — und bekam nie eine Rückmeldung, ohne dass es jemandem auffiel.
-- Jetzt übergibt die App das Profil ausdrücklich, genau wie bei der Einladung.
-- ---------------------------------------------------------------------------
-- Die einstellige Fassung muss weg, sonst gewinnt sie bei `rpc('join_group',
-- {input_code})` weiter — Postgres nimmt bei Ueberladung die exakte Signatur,
-- nicht die mit Vorgabewert.
drop function if exists public.join_group(text);

create or replace function public.join_group(input_code text, chosen_athlete uuid default null)
returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare gid uuid; mein_athlet uuid; gehoert boolean;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;

  select id into gid from groups
   where join_code = upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'))
     and deleted_at is null
   limit 1;
  if gid is null then raise exception 'Code unbekannt'; end if;

  if chosen_athlete is not null then
    select exists (select 1 from athletes a
                    where a.id = chosen_athlete and a.auth_user_id = auth.uid())
      into gehoert;
    if not gehoert then raise exception 'Das Sportlerprofil gehoert nicht zu diesem Konto'; end if;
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
end $$;


-- ---------------------------------------------------------------------------
-- Der Schutz-Trigger bleibt wie er ist — mit einer engen Ausnahme.
--
-- `group_members_guard` verbietet jedem, der die Gruppe nicht leitet, die
-- eigene Rolle zu aendern. Das ist richtig und bleibt. Nur: Wer eine
-- Trainer-Einladung annimmt und schon Mitglied war, lief genau dagegen und
-- blieb stiller Sportler, obwohl die Seite „du bist jetzt dabei" sagte.
--
-- Die Ausnahme ist an eine Tatsache geknuepft, die niemand selbst herstellen
-- kann: eine Einladung MIT GENAU DIESER ROLLE, die DIESE PERSON gerade
-- angenommen hat. Einladungen legt nur die Leitung an (`create_group_invites`
-- prueft `manages_group`), und das Zeitfenster ist die laufende Annahme.
-- ---------------------------------------------------------------------------
create or replace function public.group_members_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if not manages_group(new.group_id) then
    if new.role       is distinct from old.role
    or new.group_id   is distinct from old.group_id
    or new.athlete_id is distinct from old.athlete_id
    or new.user_id    is distinct from old.user_id then
      if not exists (
        select 1 from group_invites i
         where i.group_id    = new.group_id
           and i.accepted_by = auth.uid()
           and i.role        = new.role
           and i.accepted_at > now() - interval '10 seconds'
      ) then
        raise exception 'Nur die eigene Freigabe darf geändert werden';
      end if;
    end if;
  end if;
  return new;
end $$;
