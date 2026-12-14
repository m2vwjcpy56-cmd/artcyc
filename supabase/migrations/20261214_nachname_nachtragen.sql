-- Die Leitung darf einen FEHLENDEN Nachnamen nachtragen (14.12.2026)
--
-- Warum überhaupt: In der Optimierten Förderung stehen drei Sportler namens
-- „Simon" und zwei namens „Hannah". Wo der Nachname fehlt, kann der
-- Lehrgangsleiter die Rückmeldungen nicht auseinanderhalten — und zwar
-- dauerhaft, weil auch später niemand mehr weiß, welcher Simon gemeint war.
-- Gezählt am 14.12.2026: 33 Sportler ohne Nachnamen, 5 Vornamen doppelt.
--
-- Warum eine eigene Funktion: Die Zugriffsregel athletes_update lässt nur den
-- Sportler selbst, den anlegenden Trainer und Admins ran. Das soll so bleiben —
-- ein fremdes Profil geht die Leitung nichts an. Diese Funktion ist die eng
-- gezogene Ausnahme davon:
--
--   * nur die LEITUNG einer Gruppe, in der der Sportler Mitglied ist
--   * nur wenn der Nachname WIRKLICH leer ist — vorhandene werden nie
--     überschrieben, auch nicht „aus Versehen gleich wieder gesetzt"
--   * nur wenn im Vornamen-Feld kein Leerzeichen steht: wer dort schon
--     „Hannah Reichle" stehen hat, trägt den vollen Namen bereits und würde
--     sonst zu „Hannah Reichle Reichle"
--   * nichts anderes am Profil: kein Vorname, keine E-Mail, keine Disziplin
--
-- Rückgabe: true, wenn etwas geschrieben wurde; false, wenn es nichts zu tun
-- gab. KEINE Ausnahme im zweiten Fall — zwei Leitungen können dieselbe Lücke
-- gleichzeitig sehen, und die zweite soll keinen Fehler bekommen.

create or replace function public.set_member_last_name(aid uuid, nachname text)
returns boolean
language plpgsql
security definer
set search_path to 'public'
as $function$
declare sauber text;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;

  sauber := btrim(coalesce(nachname, ''));
  if sauber = '' then raise exception 'Kein Nachname angegeben'; end if;
  if length(sauber) > 80 then raise exception 'Nachname zu lang'; end if;

  -- Leitet der Aufrufer eine Gruppe, in der dieser Sportler Mitglied ist?
  if not exists (
    select 1
      from group_members mit
      join group_members chef
        on  chef.group_id = mit.group_id
       and chef.user_id   = auth.uid()
       and chef.role      = 'leiter'
      join groups g on g.id = mit.group_id and g.deleted_at is null
     where mit.athlete_id = aid
  ) then
    raise exception 'Nur die Leitung einer gemeinsamen Gruppe darf das';
  end if;

  update athletes
     set last_name = sauber
   where id = aid
     and (last_name is null or btrim(last_name) = '')
     and name not like '% %';

  return found;
end $function$;

revoke all on function public.set_member_last_name(uuid, text) from public, anon;
grant execute on function public.set_member_last_name(uuid, text) to authenticated;

comment on function public.set_member_last_name(uuid, text) is
  'Leitung trägt einen fehlenden Nachnamen nach. Überschreibt nie einen vorhandenen.';
