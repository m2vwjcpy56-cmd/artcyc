-- Video-Link auf der Abgabeseite ohne Konto.
--
-- Ruben am 16.12.2026: „Außerdem fehlt in der Liste auch der Link für
-- Dartfish bzw. für das Video." Stimmt: in der App gibt es das Feld seit
-- jeher, auf der Seite am Hallenrand fehlte es — dabei ist das genau der Ort,
-- an dem gerade ein Video entstanden ist.
--
-- Ein Parameter mit Vorgabewert reicht nicht: eine zweite Signatur daneben
-- macht den Aufruf mehrdeutig („function is not unique"). Deshalb in EINER
-- Transaktion die alte wegnehmen und die neue hinstellen — alte Clients, die
-- ohne `video` aufrufen, laufen danach unverändert weiter.
begin;

drop function if exists public.feedback_link_submit(text, uuid, text, text, text, text, text, text, date);

create function public.feedback_link_submit(
  input_code text, aid uuid, autor text, fehler text,
  anweisung text default null, uebung_code text default null,
  uebung_name text default null, wo text default null, datum date default null,
  video text default null
) returns uuid
language plpgsql security definer set search_path to 'public'
as $function$
declare
  c text := upper(regexp_replace(coalesce(input_code, ''), '[^A-Za-z0-9]', '', 'g'));
  link feedback_links%rowtype;
  neue_id uuid;
  ex_name text;
  ex_code text;
  zuletzt int;
  video_url text;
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

  -- (1b) Der Video-Link. Nur http(s) und nur eine Adresse — hier schreibt
  -- jemand ohne Konto, und was hier ankommt, wird später angeklickt.
  -- Ein „javascript:"-Link in einem Anker ist genau der Weg, auf dem so ein
  -- offenes Formular zum Problem wird.
  video_url := nullif(trim(coalesce(video, '')), '');
  if video_url is not null then
    if length(video_url) > 500 then
      raise exception 'Der Link ist zu lang (höchstens 500 Zeichen).';
    end if;
    if video_url !~* '^https?://[^\s<>"]+$' then
      raise exception 'Bitte eine vollständige Adresse eintragen (beginnt mit http:// oder https://).';
    end if;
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
    given_on, group_id, created_by, dartfish_url
  ) values (
    aid, ex_code, ex_name,
    nullif(trim(coalesce(fehler, '')), ''),
    nullif(trim(coalesce(anweisung, '')), ''),
    nullif(trim(coalesce(wo, '')), ''),
    left(trim(autor), 80),
    coalesce(datum, current_date),
    link.group_id,
    link.created_by,         -- verantwortlich ist, wer den Link erzeugt hat
    video_url
  )
  returning id into neue_id;

  update feedback_links fl
     set use_count = fl.use_count + 1, last_used_at = now()
   where fl.id = link.id;

  insert into feedback_link_uses (link_id) values (link.id);

  return neue_id;
end
$function$;

-- Ohne diese Zeile ist die ganze Abgabeseite tot: wer über den QR-Code kommt,
-- ist `anon`. Die alte Funktion hatte das Recht, ein DROP nimmt es mit.
grant execute on function public.feedback_link_submit(
  text, uuid, text, text, text, text, text, text, date, text
) to anon, authenticated, service_role;

commit;
