-- Zwei Ziele je Übung: eins mit, eins ohne Seil (Simon Vogel, 21.12.2026).
-- Der Index wird lockerer, nicht strenger. Alte App-Versionen laufen weiter.
-- NULLS NOT DISTINCT: rope = NULL heisst "egal" und ist ein eigener Platz.
-- Der neue Index entsteht zuerst, es gibt keinen Moment ohne Schutz.
--
-- Vorher:  python3 -I scripts/sicherung.py --vor "ziele-je-seil"
-- Nachher: select indexdef from pg_indexes where indexname = 'goals_aktiv_einmalig';
--          erwartet: (athlete_id, exercise_id, stage, rope) NULLS NOT DISTINCT WHERE ...
begin;
set local lock_timeout = '5s';

create unique index goals_aktiv_einmalig_je_seil
  on public.goals (athlete_id, exercise_id, stage, rope)
  nulls not distinct
  where deleted_at is null and achieved_at is null;

drop index public.goals_aktiv_einmalig;
alter index public.goals_aktiv_einmalig_je_seil rename to goals_aktiv_einmalig;

comment on index public.goals_aktiv_einmalig is
  'Je Sportler, Uebung, Stufe und Seil-Wahl (NULL = egal, true = mit, false = ohne) hoechstens ein offenes Ziel.';
commit;
