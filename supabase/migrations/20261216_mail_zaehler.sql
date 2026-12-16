-- ============================================================
-- Mail-Zähler mit Warnschwelle
-- ============================================================
-- Ruben am 16.12.2026: „Bitte überwacht das irgendwie, falls wir mal ins
-- Limit geraten sollten. Es wäre sehr ärgerlich, wenn man das nicht merkt
-- und einfach keine Mails mehr rausgehen."
--
-- Resend Free (Stand 16.12.2026, resend.com/pricing):
--   100 Mails pro Tag, 3.000 pro Monat.
-- Der Versand-Schlüssel darf NUR senden, nicht lesen — Resend kann uns den
-- Stand also nicht verraten. Deshalb zählen wir selbst.
--
-- Absichtlich OHNE Empfängeradresse: Für die Frage „wie viele noch frei?"
-- reicht Art und Zeitpunkt. Wer wann eine Einladung bekam, steht ohnehin in
-- coach_invites / group_invites.
-- ============================================================

-- `expiries` hatte bisher nur den Primärschlüssel auf id. Für `on conflict
-- (title)` weiter unten braucht es einen eindeutigen Titel — geprüft: es gibt
-- aktuell keine Dubletten, der Index greift also ohne Aufräumen.
create unique index if not exists expiries_title_uidx on public.expiries (title);

create table if not exists public.mail_log (
  id         bigint generated always as identity primary key,
  art        text        not null,              -- 'coach_invite', 'group_invite', …
  erfolg     boolean     not null default true,
  fehler     text,                              -- Resends Fehlertext, falls einer kam
  gesendet_am timestamptz not null default now()
);

create index if not exists mail_log_zeit_idx on public.mail_log (gesendet_am desc);

alter table public.mail_log enable row level security;

-- Nur Admins dürfen hineinsehen; geschrieben wird aus den Edge-Functions
-- mit dem Service-Schlüssel, der RLS ohnehin umgeht.
drop policy if exists mail_log_admin_liest on public.mail_log;
create policy mail_log_admin_liest on public.mail_log
  for select using (
    exists (select 1 from profiles p where p.id = auth.uid() and p.role = 'admin')
  );


-- ---------- Stand abfragen ----------
create or replace function public.mail_kontingent()
returns table (
  heute        integer,
  heute_limit  integer,
  monat        integer,
  monat_limit  integer,
  heute_pct    integer,
  monat_pct    integer,
  warnung      text
)
language sql
security definer
set search_path = public
as $$
  with z as (
    select
      (select count(*)::int from mail_log
         where erfolg and gesendet_am >= date_trunc('day', now())) as t,
      (select count(*)::int from mail_log
         where erfolg and gesendet_am >= date_trunc('month', now())) as m
  )
  select
    z.t, 100, z.m, 3000,
    (z.t * 100 / 100)::int,
    (z.m * 100 / 3000)::int,
    case
      when z.t >= 100 then 'TAGESLIMIT ERREICHT — es gehen keine Mails mehr raus'
      when z.m >= 3000 then 'MONATSLIMIT ERREICHT — es gehen keine Mails mehr raus'
      when z.t >= 80 then 'Tageslimit zu ' || (z.t) || ' % ausgeschöpft'
      when z.m >= 2400 then 'Monatslimit zu ' || (z.m * 100 / 3000) || ' % ausgeschöpft'
      else null
    end
  from z;
$$;

grant execute on function public.mail_kontingent() to authenticated, service_role;


-- ---------- Warnung in die Ablauf-Erinnerung einhängen ----------
-- `public.expiries` mailt automatisch an info@artcyc.app, sobald ein Eintrag
-- fällig wird. Dasselbe Rohr nutzen wir für die Mail-Warnung: ein Eintrag,
-- dessen Fälligkeitsdatum auf HEUTE springt, sobald die Schwelle reißt, und
-- sonst weit in der Zukunft liegt.
create or replace function public.mail_warnung_pruefen()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  k record;
  txt text;
begin
  select * into k from mail_kontingent();

  if k.warnung is null then
    -- Alles ruhig: Fälligkeit wegschieben, damit keine Mail rausgeht.
    update expiries
       set due_on = current_date + 365,
           note = 'Ruhig. Heute ' || k.heute || '/100, diesen Monat '
                  || k.monat || '/3000 (Stand ' || to_char(now(), 'DD.MM.YYYY HH24:MI') || ').'
     where title = 'E-Mail-Kontingent (Resend)';
    return 'ok: ' || k.heute || '/100 heute, ' || k.monat || '/3000 im Monat';
  end if;

  txt := k.warnung || '. Heute ' || k.heute || '/100, diesen Monat ' || k.monat
         || '/3000. Free-Plan: 100/Tag, 3.000/Monat. Mehr braucht Resend Pro '
         || '($20 für 50.000/Monat). Geprüft am '
         || to_char(now(), 'DD.MM.YYYY HH24:MI') || '.';

  insert into expiries (title, due_on, note)
  values ('E-Mail-Kontingent (Resend)', current_date, txt)
  on conflict (title) do update
    set due_on = current_date, note = excluded.note;

  return 'WARNUNG: ' || txt;
end;
$$;

grant execute on function public.mail_warnung_pruefen() to service_role;

-- Grundeintrag, damit die Erinnerung existiert (weit in der Zukunft = ruhig).
insert into expiries (title, due_on, note)
values ('E-Mail-Kontingent (Resend)', current_date + 365,
        'Wird stündlich geprüft. Springt auf heute, sobald das Tageslimit zu '
        || '80 % oder das Monatslimit zu 80 % ausgeschöpft ist.')
on conflict (title) do nothing;
