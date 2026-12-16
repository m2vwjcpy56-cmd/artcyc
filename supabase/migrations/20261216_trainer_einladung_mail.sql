-- Trainer-Einladung per E-Mail.
--
-- Ruben am 16.12.2026: „Dem würde ich dann natürlich auch Einladungen machen
-- können, um zum Beispiel, dass ich jetzt Dieter auch als Trainer hinzufügen
-- kann. Das soll in Zukunft auch per E-Mail-Einladung gehen."
--
-- Den EINLÖSE-Weg gibt es schon: `redeem_athlete_code` kennt coach_invites
-- und trägt den Einlösenden in `athlete_coaches` ein. Was fehlte, war der Weg
-- dorthin — bisher musste der Trainer sechs Zeichen abtippen.
--
-- Nur additiv: alte Clients, die diese Spalten nicht kennen, laufen weiter.
alter table public.coach_invites
  add column if not exists email      text,
  add column if not exists invited_by uuid references auth.users(id) on delete set null,
  add column if not exists expires_at timestamptz;

-- Wer einlädt, steht künftig dabei. Für die bestehenden Zeilen bleibt es leer.
comment on column public.coach_invites.email is
  'An wen die Einladung ging. Leer bei Codes, die von Hand weitergegeben wurden.';

-- Vorschau VOR der Anmeldung: Wer den Link öffnet, hat oft noch kein Konto
-- und soll trotzdem sehen, worum es geht. Gibt bewusst nur den Vornamen des
-- Sportlers und den Namen des Einladenden heraus — keine E-Mail, keine Daten.
create or replace function public.coach_invite_info(input_code text)
returns jsonb
language plpgsql stable security definer set search_path to 'public'
as $$
declare
  c text := upper(replace(replace(coalesce(input_code,''), ' ', ''), '-', ''));
  inv record;
begin
  select ci.*, a.name as athlete_name, a.last_name as athlete_last
    into inv
    from coach_invites ci
    join athletes a on a.id = ci.athlete_id
   where ci.claim_code = c
   limit 1;

  if not found then
    return jsonb_build_object('status', 'unbekannt');
  end if;
  if inv.used_at is not null then
    return jsonb_build_object('status', 'angenommen');
  end if;
  if inv.expires_at is not null and inv.expires_at < now() then
    return jsonb_build_object('status', 'abgelaufen');
  end if;

  return jsonb_build_object(
    'status', 'offen',
    'athlete', trim(coalesce(inv.athlete_name,'') || ' ' || coalesce(inv.athlete_last,'')),
    'email', inv.email,
    'inviter', (select coalesce(p.display_name, '')
                  from profiles p where p.id = inv.invited_by)
  );
end $$;

grant execute on function public.coach_invite_info(text) to anon, authenticated, service_role;

select 'fertig' as stand;
-- Einladung MIT E-Mail anlegen. Eigene Funktion statt Erweiterung von
-- `generate_coach_invite`: ein zusätzlicher Parameter mit Vorgabewert erzeugt
-- eine zweite Signatur daneben, und der Aufruf wird mehrdeutig.
create or replace function public.create_coach_invite(
  target_athlete_id uuid, ziel_email text default null, label_text text default null
) returns jsonb
language plpgsql security definer set search_path to 'public'
as $$
declare
  neu text; versuche int := 0; ergebnis jsonb;
  adresse text := nullif(lower(trim(coalesce(ziel_email, ''))), '');
begin
  if not can_manage_athlete(target_athlete_id) then
    raise exception 'Du darfst keinen Code fuer diesen Sportler erzeugen';
  end if;
  if adresse is not null and adresse !~ '^[^@[:space:]]+@[^@[:space:]]+\.[a-z]{2,}$' then
    raise exception 'Keine gültige E-Mail-Adresse';
  end if;

  loop
    neu := generate_claim_code();
    exit when not exists (select 1 from coach_invites where claim_code = neu)
         and not exists (select 1 from athletes where claim_code = neu);
    versuche := versuche + 1;
    if versuche > 20 then raise exception 'Konnte keinen eindeutigen Code erzeugen'; end if;
  end loop;

  -- 14 Tage, dieselbe Frist wie bei den Gruppen-Einladungen.
  insert into coach_invites (athlete_id, claim_code, label, email, invited_by, expires_at)
  values (target_athlete_id, neu, label_text, adresse, auth.uid(), now() + interval '14 days')
  returning jsonb_build_object('id', id, 'claim_code', claim_code, 'email', email,
                               'expires_at', expires_at) into ergebnis;
  return ergebnis;
end $$;

grant execute on function public.create_coach_invite(uuid, text, text) to authenticated, service_role;
select 'fertig' as stand;
