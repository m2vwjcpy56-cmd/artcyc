-- Übung für einen Sportler mit eigenem Konto anlegen (Reglement oder Grundübung).
--
-- Ein Trainer darf für seinen Sportler Trainings eintragen, aber keine Übung in
-- dessen Konto anlegen (exercises_write: nur owner_id = auth.uid()). Fehlte sie dort,
-- landete das Training an der Übung des Trainers, und der Sportler sah es nicht.
-- Diese Funktion legt genau eine Übung an, mit Name und Punkten aus dem Katalog,
-- und gibt sie zurück. Gibt es sie schon, kommt die vorhandene zurück.
--
-- Rein zusätzlich: ändert keine Tabelle und keine Regel. Rückweg:
--   drop function if exists public.uebung_fuer_sportler(uuid, text, text);

create or replace function public.uebung_fuer_sportler(
  p_athlete uuid, p_code text default null, p_base text default null)
returns setof public.exercises
language plpgsql
security definer
set search_path = public
as $$
declare
  mich   uuid := auth.uid();
  konto  uuid;
  c      text := nullif(btrim(coalesce(p_code, '')), '');
  b      text := nullif(btrim(coalesce(p_base, '')), '');
  treffer uuid;
  k_name text; k_disc text; k_punkte numeric; k_code text;
begin
  if mich is null then
    raise exception 'nicht angemeldet' using errcode = '42501';
  end if;
  if (c is null) = (b is null) then
    raise exception 'genau eine Kennung angeben' using errcode = '22023';
  end if;

  select a.auth_user_id into konto from athletes a where a.id = p_athlete;
  -- Eine Meldung für beides: Wer keinen Zugang hat, erfährt nicht, ob es den Sportler gibt.
  if not found or not coalesce(konto = mich or is_admin() or user_is_coach_of(p_athlete), false) then
    raise exception 'kein Zugang zu diesem Sportler' using errcode = '42501';
  end if;
  if konto is null then
    raise exception 'Sportler ohne eigenes Konto' using errcode = '22023';
  end if;

  if c is not null then
    -- Gültig ist der laufende Jahrgang, sonst der jüngste davor, sonst der nächste.
    select u.code, coalesce(nullif(btrim(u.name_de), ''), u.code), u.discipline, u.points
      into k_code, k_name, k_disc, k_punkte
      from uci_exercises u
     where lower(btrim(u.code)) = lower(c)
     order by (u.version::int <= extract(year from now())::int) desc,
              abs(u.version::int - extract(year from now())::int)
     limit 1;
  else
    select g.code, g.name_de, g.discipline, null::numeric
      into k_code, k_name, k_disc, k_punkte
      from base_exercises g where g.code = b limit 1;
  end if;
  if k_code is null then
    raise exception 'Übung steht nicht im Katalog' using errcode = 'P0002';
  end if;

  -- Zwei Anläufe: Legt jemand dieselbe im selben Augenblick an, greift der Unique-Index,
  -- und der zweite Durchgang findet sie.
  for i in 1..2 loop
    treffer := null;
    select e.id into treffer from exercises e
     where e.owner_id = konto and e.deleted_at is null
       and (e.athlete_id is null or e.athlete_id = p_athlete)
       and case when c is not null then lower(btrim(e.uci_code)) = lower(k_code)
                else e.base_code = k_code end
     order by coalesce(e.active, true) desc, (e.athlete_id is not null) desc, e.created_at
     limit 1;
    if treffer is not null then
      update exercises set active = true where id = treffer and not coalesce(active, true);
      return query select e.* from exercises e where e.id = treffer;
      return;
    end if;
    insert into exercises (owner_id, name, uci_code, base_code, uci_disc, points,
                           active, category_mode, default_series, has_rope_variant)
    values (konto, k_name, case when c is not null then k_code end, case when b is not null then k_code end,
            k_disc, k_punkte, true, 2, 10, false)
    on conflict do nothing
    returning id into treffer;
    if treffer is not null then
      return query select e.* from exercises e where e.id = treffer;
      return;
    end if;
  end loop;
  raise exception 'Übung ließ sich nicht anlegen';
end $$;

revoke all on function public.uebung_fuer_sportler(uuid, text, text) from public, anon;
grant execute on function public.uebung_fuer_sportler(uuid, text, text) to authenticated;
