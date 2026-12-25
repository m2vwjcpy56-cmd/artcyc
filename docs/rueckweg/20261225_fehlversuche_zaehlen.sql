-- Rückweg zu supabase/migrations/20261225_fehlversuche_zaehlen.sql: beide Funktionen Wort für
-- Wort, wie sie am 25.12.2026 in der Datenbank standen. Danach greifen die Sperren wieder nicht.
begin;
set local lock_timeout = '5s';

drop function if exists public.join_group(text, uuid);
CREATE OR REPLACE FUNCTION public.join_group(input_code text, chosen_athlete uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
grant execute on function public.join_group(text, uuid) to public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.feedback_link_open(input_code text)
 RETURNS TABLE(art text, titel text, athleten jsonb)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  c text := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));
  link feedback_links%rowtype;
  fehlversuche int;
begin
  delete from feedback_link_attempts where attempted_at < now() - interval '1 hour';
  select count(*) into fehlversuche from feedback_link_attempts
   where code_prefix = left(c, 4) and attempted_at > now() - interval '1 hour';
  if fehlversuche >= 20 then
    raise exception 'Zu viele Versuche. Bitte später erneut probieren.';
  end if;

  select * into link from feedback_links fl
   where fl.code = c and fl.revoked_at is null limit 1;

  if link.id is null then
    insert into feedback_link_attempts (code_prefix) values (left(c, 4));
    raise exception 'Dieser Link ist nicht (mehr) gültig.';
  end if;

  if link.group_id is not null then
    if not exists (select 1 from groups g where g.id = link.group_id and g.deleted_at is null) then
      raise exception 'Dieser Link ist nicht (mehr) gültig.';
    end if;
    return query
      select 'gruppe'::text,
             (select g.name from groups g where g.id = link.group_id),
             coalesce((
               select jsonb_agg(jsonb_build_object(
                        'id', a.id,
                        'name', a.name || coalesce(' ' || a.last_name, ''),
                        'discipline', coalesce(a.discipline, ''))
                      order by a.name, a.last_name)
                 from group_members m
                 join athletes a on a.id = m.athlete_id
                where m.group_id = link.group_id
                  and m.share in ('feedback', 'voll')
             ), '[]'::jsonb);
  else
    return query
      select 'sportler'::text,
             (select a.name || coalesce(' ' || a.last_name, '') from athletes a where a.id = link.athlete_id),
             coalesce((
               select jsonb_build_array(jsonb_build_object(
                        'id', a.id,
                        'name', a.name || coalesce(' ' || a.last_name, ''),
                        'discipline', coalesce(a.discipline, '')))
                 from athletes a where a.id = link.athlete_id
             ), '[]'::jsonb);
  end if;
end
$function$;

notify pgrst, 'reload schema';
commit;
