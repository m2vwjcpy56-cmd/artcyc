-- =============================================================
-- Rückmeldungen ohne Konto — Schreib-Links (QR-Code)
-- 13.12.2026
-- =============================================================
--
-- Ausgangspunkt: Lehrgangsleiter und Heimtrainer sollen Rückmeldungen
-- eintragen können, ohne sich ein Konto anzulegen. Wer die Rückmeldungen
-- ANSEHEN will, braucht weiterhin eines — die Trennung ist Absicht.
--
-- Ein Schreib-Link ist ausdrücklich NICHT der Beitritts-Code:
--   groups.join_code      → Beitritt, gibt Einblick, braucht ein Konto
--   feedback_links.code   → nur abgeben, zeigt keine fremden Einträge
-- Die beiden zu vermischen wäre genau der Fehler, den der Riegel vom
-- 11.12. (20261211_code_spalten_schuetzen.sql) verhindern sollte.
--
-- Warum RPCs und keine Edge-Function: der Ablauf braucht kein Geheimnis
-- (keinen Resend-Schlüssel, kein Modell), nur Datenbankzugriff ohne
-- Anmeldung. Vier SECURITY-DEFINER-Funktionen, die `anon` ausführen darf,
-- sind weniger bewegliche Teile als eine Function, die erst deployt werden
-- muss. Der Schutz steckt im Code selbst (22 Zeichen) plus Fehlversuchs-
-- bremse, wie bei join_group.
--
-- Zwei Dinge, die beim Bauen auffielen und hier festgehalten gehören:
--   * `exercises` hängt an `owner_id` (Konto), NICHT an einem Sportler.
--     Eine Übungsliste „des Sportlers" gibt es also gar nicht. Zur Auswahl
--     kommen deshalb die Übungen aus seinen bisherigen Rückmeldungen plus
--     eine Reglement-Suche.
--   * `uci_exercises` ist NICHT für anon lesbar — die Policy
--     `uci_exercises_select_authenticated` gilt nur für Angemeldete. Hier stand
--     zunächst das Gegenteil, und die Suche kam im Test leer zurück. Deshalb
--     `feedback_link_uci_search` weiter unten.
--   * `athletes` hat kein `deleted_at` — Sportler werden anders entfernt.

-- -------------------------------------------------------------
-- 1. Tabelle
-- -------------------------------------------------------------

create table if not exists public.feedback_links (
  id           uuid primary key default gen_random_uuid(),
  code         text not null unique,
  group_id     uuid references public.groups(id)   on delete cascade,
  athlete_id   uuid references public.athletes(id) on delete cascade,
  label        text,
  created_by   uuid not null default auth.uid(),
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz,
  last_used_at timestamptz,
  use_count    integer not null default 0,
  -- Entweder eine Gruppe (Lehrgang: Betreuer wählt den Sportler) oder genau
  -- ein Sportler (Heimtrainer: keine Auswahl nötig). Nie beides, nie keins.
  constraint feedback_links_ziel check (
    (group_id is not null and athlete_id is null) or
    (group_id is null and athlete_id is not null)
  )
);

create index if not exists feedback_links_code_idx    on public.feedback_links (code) where revoked_at is null;
create index if not exists feedback_links_group_idx   on public.feedback_links (group_id);
create index if not exists feedback_links_athlete_idx on public.feedback_links (athlete_id);

alter table public.feedback_links enable row level security;

-- Lesen/Verwalten darf, wer die Gruppe verwaltet bzw. den Sportler betreut.
drop policy if exists feedback_links_select on public.feedback_links;
create policy feedback_links_select on public.feedback_links for select
  using (
    (group_id is not null and public.manages_group(group_id))
    or (athlete_id is not null and public.can_access_athlete(athlete_id))
  );

drop policy if exists feedback_links_insert on public.feedback_links;
create policy feedback_links_insert on public.feedback_links for insert
  with check (
    created_by = auth.uid()
    and (
      (group_id is not null and public.manages_group(group_id))
      or (athlete_id is not null and public.can_access_athlete(athlete_id))
    )
  );

drop policy if exists feedback_links_update on public.feedback_links;
create policy feedback_links_update on public.feedback_links for update
  using (
    (group_id is not null and public.manages_group(group_id))
    or (athlete_id is not null and public.can_access_athlete(athlete_id))
  );

drop policy if exists feedback_links_delete on public.feedback_links;
create policy feedback_links_delete on public.feedback_links for delete
  using (
    (group_id is not null and public.manages_group(group_id))
    or (athlete_id is not null and public.can_access_athlete(athlete_id))
  );

-- Fehlversuche. Ohne Anmeldung gibt es keine user_id, deshalb über die ersten
-- vier Zeichen des eingegebenen Codes. Das bremst stures Durchprobieren,
-- ohne jemanden auszusperren, der den richtigen Link hat.
create table if not exists public.feedback_link_attempts (
  id           bigserial primary key,
  code_prefix  text not null,
  attempted_at timestamptz not null default now()
);
alter table public.feedback_link_attempts enable row level security;
create index if not exists feedback_link_attempts_zeit_idx on public.feedback_link_attempts (attempted_at);

-- -------------------------------------------------------------
-- 2. Code erzeugen
-- -------------------------------------------------------------
-- 22 Zeichen aus einem Alphabet ohne 0/O und 1/I/L — vorlesbar und per Hand
-- eintippbar, falls der QR-Code nicht gescannt werden kann.

create or replace function public.generate_feedback_code()
returns text
language plpgsql
as $$
declare
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  ergebnis text := '';
  i int;
begin
  for i in 1..22 loop
    ergebnis := ergebnis || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return ergebnis;
end
$$;

-- -------------------------------------------------------------
-- 3. Link anlegen / zurückziehen (angemeldet)
-- -------------------------------------------------------------

create or replace function public.create_feedback_link(
  gid uuid default null,
  aid uuid default null,
  bezeichnung text default null
)
returns table (id uuid, code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  neuer_code text;
  versuche int := 0;
  neue_id uuid;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if (gid is null) = (aid is null) then
    raise exception 'Entweder Gruppe oder Sportler angeben, nicht beides';
  end if;
  if gid is not null and not public.manages_group(gid) then
    raise exception 'Keine Berechtigung für diese Gruppe';
  end if;
  if aid is not null and not public.can_access_athlete(aid) then
    raise exception 'Keine Berechtigung für diesen Sportler';
  end if;

  loop
    neuer_code := public.generate_feedback_code();
    versuche := versuche + 1;
    exit when not exists (select 1 from feedback_links fl where fl.code = neuer_code);
    if versuche > 20 then raise exception 'Kein freier Code gefunden'; end if;
  end loop;

  insert into feedback_links (code, group_id, athlete_id, label, created_by)
  values (neuer_code, gid, aid, nullif(trim(coalesce(bezeichnung, '')), ''), auth.uid())
  returning feedback_links.id into neue_id;

  return query select neue_id, neuer_code;
end
$$;

create or replace function public.revoke_feedback_link(link_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  update feedback_links fl
     set revoked_at = now()
   where fl.id = link_id
     and fl.revoked_at is null
     and ( (fl.group_id   is not null and public.manages_group(fl.group_id))
        or (fl.athlete_id is not null and public.can_access_athlete(fl.athlete_id)) );
  if not found then raise exception 'Link nicht gefunden oder keine Berechtigung'; end if;
end
$$;

-- -------------------------------------------------------------
-- 4. Hilfsfunktion: gehört der Sportler zu diesem Link?
-- -------------------------------------------------------------

create or replace function public.feedback_link_passt(link feedback_links, aid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when link.athlete_id is not null then link.athlete_id = aid
    else exists (select 1 from group_members m
                  where m.group_id = link.group_id
                    and m.athlete_id = aid
                    and m.share in ('feedback', 'voll'))
  end
$$;

-- -------------------------------------------------------------
-- 5. Link öffnen (OHNE Anmeldung)
-- -------------------------------------------------------------
-- Gibt nur heraus, was zum Abgeben nötig ist: wie das Ziel heißt und welche
-- Sportler zur Auswahl stehen. KEINE Rückmeldungen, keine Trainings, keine
-- Quoten, keine Codes, keine E-Mail-Adressen.

create or replace function public.feedback_link_open(input_code text)
returns table (
  art      text,    -- 'gruppe' | 'sportler'
  titel    text,
  athleten jsonb    -- [{ id, name, discipline }]
)
language plpgsql
security definer
set search_path = public
as $$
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
$$;

-- Vorschlagsliste: die Übungen, zu denen dieser Sportler schon Rückmeldungen
-- hat. OHNE Anzahl — die Liste soll die Schreibweise vereinheitlichen, nicht
-- verraten, woran jemand wie oft scheitert: wer den Link hat, darf abgeben,
-- nicht beobachten. Die Sortierung nach Häufigkeit bleibt, sie nennt keine Zahl. Damit landet der Betreuer mit einem Tipp auf „Drehsprung" statt ihn
-- neu zu tippen — der Befund vom 29.11. war: 68 Schreibweisen für dieselbe
-- Übung. Wer etwas Neues braucht, sucht daneben im Reglement-Katalog
-- (`uci_exercises` ist für anon ohnehin lesbar) oder tippt frei.
create or replace function public.feedback_link_exercises(input_code text, aid uuid)
returns table (code text, name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  c text := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));
  link feedback_links%rowtype;
begin
  select * into link from feedback_links fl where fl.code = c and fl.revoked_at is null limit 1;
  if link.id is null then raise exception 'Dieser Link ist nicht (mehr) gültig.'; end if;
  if not public.feedback_link_passt(link, aid) then
    raise exception 'Sportler gehört nicht zu diesem Link.';
  end if;

  return query
    select coalesce(nullif(trim(f.exercise_code), ''), '') as code,
           trim(f.exercise_name) as name
      from feedback_entries f
     where f.athlete_id = aid
       and f.deleted_at is null
       and nullif(trim(coalesce(f.exercise_name, '')), '') is not null
     group by 1, 2
     order by count(*) desc, 2
     limit 40;
end
$$;

-- -------------------------------------------------------------
-- 6. Rückmeldung abgeben (OHNE Anmeldung)
-- -------------------------------------------------------------

create or replace function public.feedback_link_submit(
  input_code  text,
  aid         uuid,
  autor       text,
  fehler      text,
  anweisung   text default null,
  uebung_code text default null,   -- Reglement-Nummer, wenn bekannt
  uebung_name text default null,   -- sonst Freitext / Vorschlag
  wo          text default null,
  datum       date default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  c text := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));
  link feedback_links%rowtype;
  neue_id uuid;
  ex_name text;
  ex_code text;
begin
  select * into link from feedback_links fl where fl.code = c and fl.revoked_at is null limit 1;
  if link.id is null then raise exception 'Dieser Link ist nicht (mehr) gültig.'; end if;
  if not public.feedback_link_passt(link, aid) then
    raise exception 'Sportler gehört nicht zu diesem Link.';
  end if;

  -- Pflicht ist ein Satz — Fehlerbild ODER Handlungsanweisung (Festlegung 29.11.)
  if nullif(trim(coalesce(fehler, '')), '') is null
     and nullif(trim(coalesce(anweisung, '')), '') is null then
    raise exception 'Bitte mindestens ein Feld ausfüllen.';
  end if;
  if nullif(trim(coalesce(autor, '')), '') is null then
    raise exception 'Bitte den eigenen Namen eintragen.';
  end if;

  -- Rückmeldungen in der Zukunft gibt es nicht; sehr alte sind ein Tippfehler.
  if datum is not null and (datum > current_date or datum < current_date - interval '5 years') then
    raise exception 'Datum liegt außerhalb des gültigen Bereichs.';
  end if;

  -- Ist eine Reglement-Nummer dabei, kommt der Name AUS DEM REGLEMENT, nicht
  -- aus dem Formular (siehe Memory „Import-Namen auflösen"): ein getippter
  -- Name darf nie als Wahrheit in die Datenbank.
  ex_code := nullif(trim(coalesce(uebung_code, '')), '');
  if ex_code is not null then
    select u.name_de into ex_name from uci_exercises u where u.code = ex_code;
    if ex_name is null then
      -- Nummer unbekannt: lieber als Freitext führen als eine falsche Nummer
      ex_code := null;
      ex_name := nullif(trim(coalesce(uebung_name, '')), '');
    end if;
  else
    ex_name := nullif(trim(coalesce(uebung_name, '')), '');
  end if;

  insert into feedback_entries (
    athlete_id, exercise_code, exercise_name,
    fehlerbild, handlungsanweisung, context, given_by,
    given_on, group_id, created_by
  ) values (
    aid, ex_code, ex_name,
    nullif(trim(coalesce(fehler, '')), ''),
    nullif(trim(coalesce(anweisung, '')), ''),
    nullif(trim(coalesce(wo, '')), ''),
    left(trim(autor), 80),
    coalesce(datum, current_date),
    link.group_id,
    link.created_by          -- verantwortlich ist, wer den Link erzeugt hat
  )
  returning id into neue_id;

  update feedback_links fl
     set use_count = fl.use_count + 1, last_used_at = now()
   where fl.id = link.id;

  return neue_id;
end
$$;

-- -------------------------------------------------------------
-- 7. Rechte
-- -------------------------------------------------------------

revoke all on function public.generate_feedback_code() from public;
revoke all on function public.feedback_link_passt(feedback_links, uuid) from public;

grant execute on function public.create_feedback_link(uuid, uuid, text) to authenticated;
grant execute on function public.revoke_feedback_link(uuid) to authenticated;

-- Diese drei dürfen ohne Anmeldung laufen — das ist der ganze Punkt.
grant execute on function public.feedback_link_open(text) to anon, authenticated;
grant execute on function public.feedback_link_exercises(text, uuid) to anon, authenticated;
grant execute on function public.feedback_link_submit(text, uuid, text, text, text, text, text, text, date) to anon, authenticated;

-- -------------------------------------------------------------
-- 8. Reglement-Suche am Link (OHNE Anmeldung)
-- -------------------------------------------------------------
-- Die Tabelle dafür für `anon` freizugeben wäre zu viel: in der Aufbereitung
-- des Katalogs steckt Arbeit (siehe Memory „Reglement-Katalog"). Wer den
-- QR-Code aus der Halle hat, darf suchen — und höchstens 30 Zeilen sehen.

create or replace function public.feedback_link_uci_search(
  input_code text,
  term text,
  disziplin text default '1er'
)
returns table (code text, name text, points numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  c text := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));
  q text := trim(coalesce(term, ''));
begin
  if not exists (select 1 from feedback_links fl where fl.code = c and fl.revoked_at is null) then
    raise exception 'Dieser Link ist nicht (mehr) gültig.';
  end if;
  if length(q) < 2 then return; end if;

  return query
    select u.code, u.name_de, u.points
      from uci_exercises u
     where u.version = '2026'
       and u.discipline = coalesce(nullif(disziplin, ''), '1er')
       -- Wer mit einer Ziffer anfängt, meint die Übungsnummer.
       and case when q ~ '^[0-9]' then u.code ilike q || '%'
                else u.name_de ilike '%' || q || '%' end
     order by u.code
     limit 30;
end
$$;

grant execute on function public.feedback_link_uci_search(text, text, text) to anon, authenticated;

comment on table public.feedback_links is
  'Schreib-Links für Rückmeldungen ohne Konto (QR-Code). Gibt NUR Schreibrecht, nie Einblick. Nicht mit groups.join_code verwechseln.';
