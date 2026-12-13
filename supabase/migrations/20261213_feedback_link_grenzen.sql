-- =============================================================
-- Rückmelde-Links: zwei Bremsen nachgezogen
-- =============================================================
--
-- Der Code hängt in der Halle. Jeder, der vorbeiläuft, kann ihn abfotografieren
-- und danach aus dem Wohnzimmer schreiben. Das ist gewollt — aber bisher
-- völlig ungebremst:
--
--   1. KEINE LÄNGE. `autor` wurde auf 80 Zeichen gekürzt, Fehlerbild,
--      Anweisung, Ort und Übungsname gar nicht. Ein verklemmtes Formular
--      oder ein Scherzkeks konnte megabyteweise Text einschicken.
--      Zum Vergleich: die längste echte Rückmeldung von 174 hat 392 Zeichen.
--
--   2. KEINE MENGE. Für FALSCHE Codes gibt es eine Bremse
--      (feedback_link_attempts, 20 Versuche je Stunde). Für richtige nicht —
--      mit einem gültigen Code ließen sich beliebig viele Einträge anlegen.
--
-- Beide Grenzen sind so gesetzt, dass niemand sie im Alltag spürt:
-- 2000 Zeichen sind das Fünffache der längsten echten Rückmeldung, und
-- 150 Einsendungen je Stunde reichen für einen Lehrgang mit vierzig
-- Teilnehmern, die alle drei Sachen aufschreiben.
--
-- Nicht abschneiden, sondern ablehnen: Ein stillschweigend gekürzter Text
-- wäre schlimmer als eine Fehlermeldung — der Verfasser merkt nicht, dass
-- die Hälfte fehlt.
--
-- ⚠️ Gezählt wird in einer EIGENEN Tabelle, nicht an `feedback_entries`.
-- Erster Versuch war, dort die letzte Stunde zu zählen — das zählt aber auch
-- mit, was die Leitung selbst in der App einträgt. Ein Excel-Import mit 174
-- Zeilen hätte den Hallen-Code danach eine Stunde lahmgelegt.

create table if not exists public.feedback_link_uses (
  id      bigserial primary key,
  link_id uuid not null references public.feedback_links(id) on delete cascade,
  used_at timestamptz not null default now()
);
create index if not exists feedback_link_uses_idx
  on public.feedback_link_uses (link_id, used_at desc);

-- Niemand liest oder schreibt hier direkt: die Zeilen entstehen nur in der
-- Funktion unten, und die läuft als `security definer`. Deshalb RLS an und
-- keine einzige Policy — das sperrt anon und authenticated komplett aus.
alter table public.feedback_link_uses enable row level security;

-- RLS allein verbarg die Zeilen zwar schon (die Abfrage kam leer zurück),
-- aber erlaubt war sie. Ohne Grant kommt stattdessen ein glattes 401 —
-- die Tabelle existiert für Clients gar nicht erst.
revoke all on public.feedback_link_uses from anon, authenticated;
revoke all on sequence public.feedback_link_uses_id_seq from anon, authenticated;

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
  zuletzt int;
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

  -- (1) Länge. Großzügig, aber endlich.
  if length(coalesce(fehler, '')) > 2000 or length(coalesce(anweisung, '')) > 2000 then
    raise exception 'Der Text ist zu lang (höchstens 2000 Zeichen je Feld).';
  end if;
  if length(coalesce(wo, '')) > 200 or length(coalesce(uebung_name, '')) > 200 then
    raise exception 'Der Text ist zu lang (höchstens 200 Zeichen).';
  end if;

  -- (2) Menge je Link und Stunde. Gezählt wird nur, was ÜBER DEN LINK kam —
  -- was die Leitung selbst in der App einträgt, zählt nicht mit.
  delete from feedback_link_uses u where u.used_at < now() - interval '2 hours';
  select count(*) into zuletzt
    from feedback_link_uses u
   where u.link_id = link.id and u.used_at > now() - interval '1 hour';
  if zuletzt >= 150 then
    raise exception 'Zu viele Rückmeldungen in kurzer Zeit. Bitte später noch einmal versuchen.';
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

  insert into feedback_link_uses (link_id) values (link.id);

  return neue_id;
end
$$;

grant execute on function public.feedback_link_submit(text, uuid, text, text, text, text, text, text, date)
  to anon, authenticated;
