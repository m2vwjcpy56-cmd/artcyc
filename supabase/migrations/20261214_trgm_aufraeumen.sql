-- pg_trgm ins richtige Schema, plus Suchindex (14.12.2026)
--
-- Beim Durchtesten aufgefallen: Mein `create extension if not exists pg_trgm`
-- aus 20261214_uebung_vorschlagen.sql hatte kein Schema angegeben und landete
-- deshalb in `public` — als einzige Erweiterung überhaupt. Alle anderen
-- (pgcrypto, uuid-ossp, pg_net, pg_stat_statements) liegen in `extensions`,
-- so wie Supabase es vorsieht. `public` gehört den Nutzertabellen.
--
-- Das Verschieben ist für die Funktionen unkritisch: `suggest_exercise_for_name`
-- hat `set search_path to 'public', 'extensions'` und findet `similarity()`
-- danach genauso.
--
-- Dazu zwei Trigramm-Indizes. Ohne sie liest jede Ähnlichkeitssuche alle 2069
-- Reglement-Zeilen — gemessen rund 50 ms je Name. Beim Abarbeiten von 66
-- offenen Namen summiert sich das.

alter extension pg_trgm set schema extensions;

create index if not exists uci_exercises_name_de_trgm
  on uci_exercises using gin (lower(name_de) extensions.gin_trgm_ops);

create index if not exists base_exercises_name_de_trgm
  on base_exercises using gin (lower(name_de) extensions.gin_trgm_ops);
