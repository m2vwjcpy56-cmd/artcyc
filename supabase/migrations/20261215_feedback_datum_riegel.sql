-- Rückmeldungs-Datum: Reparatur Nummer zwei, und diesmal ein Riegel davor
--
-- Was passiert ist (zum zweiten Mal):
--
--   11.12.  `given_on` kam nachträglich zur Tabelle, mit `default CURRENT_DATE`.
--           Alle 173 Altzeilen bekamen den Tag der Umstellung.
--   13.12.  Repariert: 125 Tage aus `created_at`, 48 aus der Quell-Excel.
--           Stand danach: 173 von 173 mit echtem Datum, 73 verschiedene Tage.
--   14.12.  `docs/feedback-import-seed.sql` lief ein zweites Mal. Dessen erste
--           Zeile ist `DELETE FROM feedback_entries WHERE created_by IS NULL`,
--           und die darauf folgende Spaltenliste des INSERT enthält `given_on`
--           NICHT. Also: 170 Zeilen gelöscht, 170 neu eingefügt (neue IDs),
--           Datum wieder auf CURRENT_DATE = 14.12. Die Reparatur war weg.
--
-- Das Muster ist beide Male dasselbe: eine Spaltenvorgabe, die „heute" sagt,
-- trifft auf Daten, die aus der Vergangenheit kommen. Reparieren allein hilft
-- nicht — der nächste Import würde es ein drittes Mal überschreiben. Deshalb
-- stehen hier zwei Schritte: die Daten zurück, und die Vorgabe weg.

-- ---------------------------------------------------------------------------
-- 1. Daten zurück aus der Sicherung
-- ---------------------------------------------------------------------------
--
-- `sicherung_feedback_20261214` wurde am 14.12. um 00:49 gezogen, also VOR dem
-- zweiten Seed-Lauf um 19:04. Sie hat alle 173 Zeilen mit 73 verschiedenen
-- Tagen (20.12.2023 bis 18.06.2026).
--
-- Die IDs taugen nicht als Schlüssel: der Seed hat neue vergeben. Zugeordnet
-- wird über Sportler + Übungsname + Fehlerbild + Handlungsanweisung. Geprüft:
-- diese vier Felder sind in beiden Tabellen eindeutig (0 Doppelte) und treffen
-- 173 von 173.
--
-- `created_at` kommt mit zurück: der zweite Seed-Lauf hat auch den bei 48
-- Zeilen auf „jetzt" gesetzt — das sind genau die Zeilen, deren Startzeit im
-- US-Textformat in der Excel steht und die der Seed darum nicht lesen konnte
-- (29 bei Hannah Schneider, 19 bei Maximilian Keller).

do $$
declare n int;
begin
  if to_regclass('public.sicherung_feedback_20261214') is null then
    raise exception 'Sicherungstabelle fehlt — ohne sie ist die Zuordnung nicht möglich';
  end if;

  -- Sicherheitsnetz: Ausgangslage dieses Laufs festhalten
  drop table if exists public.feedback_datum_backup_20261215;
  create table public.feedback_datum_backup_20261215 as
    select id, athlete_id, exercise_name, fehlerbild, given_on, created_at
    from public.feedback_entries;
  alter table public.feedback_datum_backup_20261215 enable row level security;

  update public.feedback_entries f
     set given_on   = s.given_on,
         created_at = s.created_at
    from public.sicherung_feedback_20261214 s
   where s.athlete_id = f.athlete_id
     and coalesce(s.exercise_name, '')        = coalesce(f.exercise_name, '')
     and coalesce(s.fehlerbild, '')           = coalesce(f.fehlerbild, '')
     and coalesce(s.handlungsanweisung, '')   = coalesce(f.handlungsanweisung, '')
     and (f.given_on is distinct from s.given_on
          or f.created_at is distinct from s.created_at);

  get diagnostics n = row_count;
  raise notice 'Datum zurückgeholt: % Zeilen', n;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Der Riegel: die Vorgabe „heute" kommt weg
-- ---------------------------------------------------------------------------
--
-- Beide Apps setzen `given_on` beim Anlegen immer selbst (Web:
-- `given_on: datum || heuteIso()`, iOS: `i.givenOn.isEmpty ? DateText.today()`).
-- Die Spaltenvorgabe wird im laufenden Betrieb also gar nicht gebraucht — sie
-- greift nur dort, wo sie schadet: bei Importen mit altem `created_at`.
--
-- An ihre Stelle tritt ein Trigger, der auf `created_at` zurückfällt statt auf
-- den heutigen Tag. Die Vorgabe MUSS dafür weg: sonst füllt Postgres sie,
-- bevor der Trigger läuft, und der sähe nie ein NULL.

alter table public.feedback_entries alter column given_on drop default;

create or replace function public.feedback_given_on_fuellen()
returns trigger
language plpgsql
as $$
begin
  if new.given_on is null then
    new.given_on := coalesce(new.created_at, now())::date;
  end if;
  return new;
end $$;

drop trigger if exists feedback_given_on_fuellen on public.feedback_entries;
create trigger feedback_given_on_fuellen
  before insert on public.feedback_entries
  for each row execute function public.feedback_given_on_fuellen();

comment on column public.feedback_entries.given_on is
  'Tag, an dem die Rückmeldung gegeben wurde. Keine Vorgabe: fehlt sie beim '
  'Anlegen, füllt der Trigger feedback_given_on_fuellen sie aus created_at. '
  'NICHT auf CURRENT_DATE zurückstellen — das hat am 11.12. und am 14.12.2026 '
  'je einen ganzen Importbestand auf den Importtag geklemmt.';
