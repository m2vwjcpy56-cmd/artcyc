-- Der Gruppen-Code wird ein Link (11.12.2026)
--
-- Bisher musste man den Beitritts-Code abtippen. Der Code ist aber nur der
-- Inhalt eines Links — das Abtippen ist der unnötige Teil. Ein Link lässt sich
-- in die Lehrgangs-Gruppe schicken, und wer ihn öffnet, bekommt dieselbe Seite
-- wie bei einer Einladung: Gruppenname, Profilwahl, ein Knopf.
--
-- Der Code bleibt sichtbar — für den Fall, dass jemand im Raum steht und ihn
-- vorgelesen bekommt. Er ist dann aber nur noch die Rückfallebene.

-- ---------------------------------------------------------------------------
-- 1. Was hinter einem Gruppen-Link steht
-- ---------------------------------------------------------------------------
-- Ohne Anmeldung aufrufbar, damit die Seite schon etwas zeigt, bevor man sich
-- anmeldet — genau wie `group_invite_info`. Herausgegeben wird nur der Name
-- und die Mitgliederzahl; die Mitgliederliste bleibt verschlossen.
--
-- ⚠️ MIT BREMSE. Solange der Code abgetippt werden musste, war Raten mühsam.
-- In einem Link ist es ein Skript: 32^6 ≈ 1,07 Milliarden Möglichkeiten sind
-- viel für einen Menschen und wenig für eine Maschine. `redeem_athlete_code`
-- hat diese Bremse längst, `join_group` hatte keine.
create or replace function public.group_by_code(input_code text)
returns table (out_name text, out_members int, out_status text)
language plpgsql security definer set search_path to 'public' as $$
declare sauber text; g record; fehlversuche int;
begin
  sauber := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));

  -- Die Bremse zählt nur bei Angemeldeten; ohne Anmeldung gibt es keinen
  -- Schlüssel, an dem man zählen könnte. Deshalb ist die Seite ohne Anmeldung
  -- auch nur ein Schaufenster — beitreten kann man erst danach.
  if auth.uid() is not null then
    delete from claim_code_attempts where attempted_at < now() - interval '1 hour';
    select count(*) into fehlversuche from claim_code_attempts
     where user_id = auth.uid() and attempted_at > now() - interval '1 hour';
    if fehlversuche >= 10 then
      return query select null::text, null::int, 'gesperrt'::text;
      return;
    end if;
  end if;

  select gr.id, gr.name into g from groups gr
   where gr.join_code = sauber and gr.deleted_at is null limit 1;

  if not found then
    if auth.uid() is not null then
      insert into claim_code_attempts (user_id, attempted_at) values (auth.uid(), now());
    end if;
    return query select null::text, null::int, 'unbekannt'::text;
    return;
  end if;

  return query
    select g.name::text,
           (select count(*)::int from group_members m where m.group_id = g.id),
           (case when exists (select 1 from group_members m
                               where m.group_id = g.id and m.user_id = auth.uid())
                 then 'schon_dabei' else 'offen' end)::text;
end $$;

grant execute on function public.group_by_code(text) to anon, authenticated;


-- ---------------------------------------------------------------------------
-- 2. Dieselbe Bremse beim Beitritt selbst
-- ---------------------------------------------------------------------------
-- Sonst nützt die Bremse in `group_by_code` nichts: man könnte `join_group`
-- direkt im Kreis aufrufen und daran erkennen, wann ein Code stimmt.
create or replace function public.join_group(input_code text, chosen_athlete uuid default null)
returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare gid uuid; mein_athlet uuid; gehoert boolean; fehlversuche int;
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
