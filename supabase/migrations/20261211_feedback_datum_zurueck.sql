-- =====================================================================
-- Das Datum der Rückmeldungen zurückholen
-- =====================================================================
--
-- Befund am 11.12.2026: 170 von 173 Feedback-Einträgen trugen als `given_on`
-- den 11.12.2026. In der App stand deshalb alles unter „HEUTE", und die
-- KI-Zusammenfassung konnte über die Entwicklung nichts sagen — für sie war
-- alles am selben Tag passiert.
--
-- Woher kommt das? `docs/feedback-import-seed.sql` (Dieters Forms-Excel)
-- schreibt das echte Datum nach `created_at`: „created_at = Startzeit aus der
-- Excel". 121 Zeilen tragen dort einen Zeitstempel von Dezember 2023 bis Juni
-- 2026. Die übrigen 48 Zeilen haben in der Excel KEIN Datum — die Vorlage
-- schreibt für sie `now()`, also den Tag des Einspielens.
--
-- `given_on` kam später dazu, mit `default current_date`. Die Altzeilen
-- bekamen damit den Tag der Migration statt den Tag der Rückmeldung.
--
-- Diese Datei holt das Datum für die Zeilen zurück, bei denen es noch da ist.
-- Die 48 ohne Datum bleiben unangetastet: raten wäre schlimmer als sichtbar
-- falsch. Wenn die Original-Excel ein Datum für sie hat, lässt sich das
-- nachziehen.
--
-- Vorher wird gesichert. Die Tabelle bleibt stehen, bis Ruben sagt, dass es
-- passt.
-- =====================================================================

create table if not exists public.feedback_datum_backup_20261211 (
  id uuid primary key,
  given_on_alt date,
  created_at timestamptz,
  gesichert_am timestamptz not null default now()
);
alter table public.feedback_datum_backup_20261211 enable row level security;
-- Keine Policy: nur der Dienstschlüssel kommt heran.

insert into public.feedback_datum_backup_20261211 (id, given_on_alt, created_at)
select id, given_on, created_at from public.feedback_entries
on conflict (id) do nothing;

-- Nur Zeilen, deren `created_at` NICHT der Einspieltag ist — nur dort steht
-- ein echtes Datum.
update public.feedback_entries f
   set given_on = f.created_at::date
 where f.created_at::date < date '2026-12-11'
   and f.given_on is distinct from f.created_at::date;
