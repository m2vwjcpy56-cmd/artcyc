-- Rückweg zu supabase/migrations/20261224_uebung_fuer_sportler.sql: nimmt nur die Funktion
-- weg. Übungen, die sie angelegt hat, bleiben stehen; sie gehören dem Sportler.
-- Danach melden Web und iPhone beim ersten Tipp „Diese Übung fehlt bei … noch.“, sonst nichts.
begin;
set local lock_timeout = '5s';

drop function if exists public.uebung_fuer_sportler(uuid, text, text);

commit;
