-- Grundübungen: eine Ebene ÜBER dem Reglement (14.12.2026)
--
-- Warum überhaupt:
-- Von 173 Rückmeldungen tragen 170 keine Übungsnummer, und die Hälfte davon
-- scheitert nicht an Tippfehlern, sondern an einer fehlenden Ebene. Das
-- Reglement unterscheidet nach Ausführung — „Lenkerhandstand HR. / R. / S / 8"
-- sind vier Nummern. Der Trainer schreibt „Lenkerhandstand". Keine Software
-- kann daraus die Variante erraten, und Ruben soll auch nicht 67 Mal raten
-- müssen.
--
-- Ruben am 14.12.2026: „Drehsprung gibt es verschiedenfach. Das ist die
-- allgemeine Dachübung Drehsprung. Weiß nicht, ob wir das irgendwie in unserem
-- eigenen Reglement noch hinzufügen müssen." — und zur Form: „Das soll ja dann
-- für Programm erstellen und so nicht auswählbar sein, muss aber auch trotzdem
-- irgendwie in unserer Datenbank sicher abgelegt sein und darf nicht als
-- irgendwie Nebenprodukt oder so einfach gehandhabt werden."
--
-- Deshalb eigene Tabellen und NICHT eine Zeile in uci_exercises:
--   * uci_exercises ist die offizielle UCI-Tabelle. Dort sind schon zweimal
--     Fehler durch Eigenbauten entstanden, seitdem sitzt ein CHECK-Riegel
--     darauf. Eine erfundene Zeile wäre genau der Rückfall.
--   * Eine Grundübung hat KEINE Punktzahl. In uci_exercises wäre `points`
--     entweder gelogen oder NULL — und NULL bricht jede Wertungsrechnung.
--   * Der Programm-Editor liest uci_exercises. Liegt die Grundübung woanders,
--     ist sie dort gar nicht erst wählbar — ohne eine einzige Abfrage-Änderung,
--     also auch nicht durch Vergesslichkeit später.
--
-- Warum zwei Arten (`kind`):
--   'ausfuehrung' — dieselbe Übung, nur anders gefahren: HR. / R. / S / 8.
--                   Das ist der Normalfall und lässt sich aus dem Namen
--                   ableiten (Endung abschneiden).
--   'dach'        — ein echter Oberbegriff über verschiedene Übungen, wie
--                   „Drehsprung" über die Übergänge 1172–1174 UND die freien
--                   Drehsprünge 1175a–e. Das kann KEIN Automat finden, das
--                   ist Trainerwissen und wird von Hand gepflegt.
--
-- Nachgeprüft, bevor ich das gebaut habe: Der Zahlenstamm der Übungsnummer
-- taugt NICHT als Grundübung. 1124 enthält fünf verschiedene Übungen
-- (Lenkerhandstand, Vorhebehalte-, Schweizer, Deutscher, Lenkerstützgrätsche),
-- 1172 lauter verschiedene Übergänge plus den Drehscherensprung. Nur bei 1103
-- passt es zufällig. Eine Ableitung über den Stamm hätte also Übungen
-- zusammengeworfen, die nichts miteinander zu tun haben.

create table if not exists base_exercises (
  code        text primary key,
  name_de     text not null,
  name_en     text,
  name_fr     text,
  -- Disziplin wie in uci_exercises ('1er', '2er', '4er', '6er').
  -- NULL heißt bewusst „gilt übergreifend".
  discipline  text,
  kind        text not null default 'ausfuehrung'
                check (kind in ('ausfuehrung', 'dach')),
  created_at  timestamptz not null default now()
);

comment on table base_exercises is
  'Grundübungen — eine Ebene ÜBER dem UCI-Reglement. Ohne Punktzahl, nicht im Programm-Editor wählbar. Siehe Migration 20261214_grunduebungen.sql.';
comment on column base_exercises.kind is
  'ausfuehrung = dieselbe Übung in HR./R./S/8; dach = Oberbegriff über verschiedene Übungen (von Hand gepflegt)';

-- Welche Reglement-Nummern gehören zu einer Grundübung.
-- Kein Fremdschlüssel auf uci_exercises: deren Schlüssel ist (code, version),
-- und eine Grundübung soll eine Nummer über Reglement-Fassungen hinweg halten
-- können. Die Prüfung, dass es die Nummer gibt, macht der Trigger darunter.
create table if not exists base_exercise_members (
  base_code  text not null references base_exercises(code) on delete cascade,
  uci_code   text not null,
  primary key (base_code, uci_code)
);

create index if not exists base_exercise_members_uci_idx
  on base_exercise_members (uci_code);

comment on table base_exercise_members is
  'Zuordnung Grundübung → Reglement-Nummern. Eine Nummer darf in mehreren Grundübungen stehen (Ausführung UND Dach).';

-- Eine Nummer, die es im Reglement nicht gibt, hat hier nichts zu suchen.
-- Ohne diesen Riegel wären Tippfehler in der Zuordnung unsichtbar — und genau
-- die wollen wir ja gerade loswerden.
create or replace function public.base_exercise_member_guard()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not exists (select 1 from uci_exercises u where u.code = new.uci_code) then
    raise exception 'Übungsnummer % steht nicht im Reglement', new.uci_code;
  end if;
  return new;
end $function$;

drop trigger if exists base_exercise_member_guard_trg on base_exercise_members;
create trigger base_exercise_member_guard_trg
  before insert or update on base_exercise_members
  for each row execute function public.base_exercise_member_guard();

-- Lesen darf jeder Angemeldete (es ist ein Katalog, kein Nutzerdatum).
-- Schreiben niemand über die Schnittstelle: Grundübungen werden gepflegt wie
-- das Reglement selbst, über Migrationen. Damit kann auch kein Konto dem
-- anderen den Katalog verbiegen.
alter table base_exercises         enable row level security;
alter table base_exercise_members  enable row level security;

drop policy if exists base_exercises_select on base_exercises;
create policy base_exercises_select on base_exercises
  for select to authenticated using (true);

drop policy if exists base_exercise_members_select on base_exercise_members;
create policy base_exercise_members_select on base_exercise_members
  for select to authenticated using (true);

-- Eine Rückmeldung darf an einer Grundübung hängen, wenn die genaue Nummer
-- nicht bekannt ist. Additiv: alte Clients kennen die Spalte nicht und
-- verlieren nichts. SET NULL, nicht CASCADE — verschwindet eine Grundübung,
-- soll die Rückmeldung bleiben (sie ist das Wertvolle, nicht die Zuordnung).
alter table feedback_entries
  add column if not exists base_code text references base_exercises(code) on delete set null;

create index if not exists feedback_entries_base_code_idx
  on feedback_entries (base_code) where base_code is not null;

comment on column feedback_entries.base_code is
  'Grundübung, wenn die genaue Übungsnummer nicht bekannt ist (z. B. „Drehsprung" ohne Angabe welcher).';
