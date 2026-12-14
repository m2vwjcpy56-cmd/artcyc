-- Übungen je Sportler
--
-- Bisher gehörte eine Übung dem Konto. Das passte nicht zur Wirklichkeit:
-- von 50 tatsächlich trainierten Übungen werden 44 von genau EINEM Sportler
-- gefahren. Die Einstellungen einer Übung (Stufen, Seriengröße, Zielquote)
-- sind damit faktisch persönlich, standen aber am Konto.
--
-- Der Umbau ist ADDITIV, nach demselben Muster wie programs.athlete_id
-- (27.09.): eine neue Spalte, leer heißt „gilt fürs ganze Konto". Nichts
-- wird weggenommen, nichts umgedeutet. Alte App-Versionen kennen die Spalte
-- nicht, lesen und schreiben sie nicht — sie legen weiter Konto-Übungen an
-- und sehen alles wie bisher. Genau deshalb kann hier nicht passieren, was
-- am 11.12. passiert ist (siehe artcyc-db-bricht-alte-clients).
--
-- ON DELETE SET NULL, NICHT CASCADE — und das ist kein Geschmack:
-- sessions.exercise_id und goals.exercise_id hängen mit CASCADE an exercises.
-- Wäre athlete_id ein CASCADE, würde das Löschen eines Sportlers seine
-- Übungen löschen und über diesen zweiten Schritt die Trainings ANDERER
-- Sportler an denselben Übungen mitreißen (6 Übungen werden geteilt).
-- Mit SET NULL wird die Übung wieder eine Konto-Übung, und alles bleibt da.

alter table exercises
  add column if not exists athlete_id uuid references athletes(id) on delete set null;

comment on column exercises.athlete_id is
  'Sportler, dem diese Übung gehört. NULL = gilt für das ganze Konto (Altbestand und bewusst geteilte Übungen).';

create index if not exists exercises_athlete_id_idx on exercises (athlete_id);

-- Der Eindeutigkeits-Riegel muss mitwachsen.
--
-- Alt: eine Übungsnummer durfte je Konto nur EINMAL vorkommen. Damit könnten
-- Hannah und Ruben nicht beide einen „Drehsprung" haben — der Umbau wäre
-- wirkungslos.
--
-- coalesce() ist Pflicht, kein Beiwerk: In einem Unique-Index gilt NULL nicht
-- als gleich NULL. Ohne coalesce wären plötzlich beliebig viele Konto-Übungen
-- mit derselben Nummer erlaubt — der Riegel hätte sich beim Erweitern selbst
-- geöffnet.
--
-- Erst den neuen Index anlegen, dann den alten entfernen: so gibt es keinen
-- Moment, in dem gar kein Riegel greift.

create unique index if not exists exercises_owner_athlete_code_uniq
  on exercises (owner_id,
                coalesce(athlete_id, '00000000-0000-0000-0000-000000000000'::uuid),
                lower(btrim(uci_code)))
  where deleted_at is null
    and coalesce(active, true)
    and uci_code is not null
    and btrim(uci_code) <> '';

drop index if exists exercises_owner_code_active_uniq;
