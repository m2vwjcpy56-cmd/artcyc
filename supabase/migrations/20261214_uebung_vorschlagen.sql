-- ⚠️ ÜBERHOLT durch 20261214_uebung_vorschlagen_v2.sql (am selben Tag).
-- Dort bekommt die Funktion eine Spalte mehr (discipline) und eine optionale
-- Disziplin; das Warum steht in jener Datei. Diese Fassung bleibt stehen,
-- weil Migrationen eine Chronik sind und nicht umgeschrieben werden.
--
-- Der DROP darunter macht sie wiederholbar: Ohne ihn scheitert ein erneuter
-- Lauf mit „cannot change return type of existing function", sobald v2 schon
-- angewendet wurde. Beim Durchtesten aller Migrationen aufgefallen.
drop function if exists public.suggest_exercise_for_name(text, text, real);

-- Übungsnamen zuordnen: Vorschläge, keine Entscheidungen (14.12.2026)
--
-- Ruben zum Tippfehler-Problem: „Sowas ist ja kein Zustand, das darf auch
-- nicht später in der App passieren. Das muss irgendwie erkennen oder dich
-- fragen, ist das die Übung oder sonst noch was?"
--
-- Das „oder dich fragen" ist der Kern. Die Funktion hier ENTSCHEIDET NICHTS.
-- Sie legt Kandidaten vor, mit Güte und Begründung, und der Trainer wählt.
-- Grund: Bei „Übergang Reitsitzsteiger Lenkersitzsteiger Schultersitz" gegen
-- „… Schulterstand" liegt die Ähnlichkeit bei über 95 % — und es sind zwei
-- verschiedene Übungen. Ein Automat hätte hier Daten zerstört.
--
-- Vier Trefferarten, absteigend nach Verlässlichkeit:
--   'grundexakt'  — der Name IST eine Grundübung („Drehsprung"). Beste
--                   Antwort, wenn die genaue Nummer gar nicht feststeht.
--   'exakt'       — der Name ist wortgleich eine Reglement-Übung.
--   'anfang'      — die Reglement-Übung fängt mit dem Namen an
--                   („Lenkerhandstand" → „Lenkerhandstand HR.").
--   'aehnlich'    — Trigramm-Ähnlichkeit, fängt die Tippfehler
--                   („Drehspung", „Lenkerstaddrehung").
--
-- Die Güte ist bewusst gestaffelt und nicht die rohe Ähnlichkeit: ein
-- exakter Treffer soll immer über einem 98-%-Beinahe-Treffer stehen.

create extension if not exists pg_trgm;

create or replace function public.suggest_exercise_for_name(
  suchname text,
  disziplin text default '1er',
  grenze   real default 0.45
)
returns table (
  art    text,      -- 'base' (Grundübung) | 'uci' (Reglement-Nummer)
  code   text,
  name   text,
  punkte numeric,
  guete  real,
  grund  text
)
language sql
stable
security definer
set search_path to 'public', 'extensions'
as $function$
  with suche as (
    select lower(btrim(coalesce(suggest_exercise_for_name.suchname, ''))) as s
  )
  -- 1. Grundübung, wortgleich
  select 'base', b.code, b.name_de, null::numeric, 1.0::real, 'grundexakt'
    from base_exercises b, suche
   where lower(btrim(b.name_de)) = suche.s
     and (b.discipline is null or b.discipline = disziplin)

  union all
  -- 2. Reglement-Übung, wortgleich
  select 'uci', u.code, u.name_de, u.points, 0.99::real, 'exakt'
    from uci_exercises u, suche
   where lower(btrim(u.name_de)) = suche.s
     and u.discipline = disziplin

  union all
  -- 3. Reglement-Übung, die so anfängt. Das ist der Fall „Lenkerhandstand"
  --    gegen „Lenkerhandstand HR./R./S/8" — vier Treffer, alle gleich gut;
  --    deshalb steht darüber meist die Grundübung aus 1.
  select 'uci', u.code, u.name_de, u.points, 0.9::real, 'anfang'
    from uci_exercises u, suche
   where u.discipline = disziplin
     and suche.s <> ''
     and lower(btrim(u.name_de)) like suche.s || ' %'

  union all
  -- 4. Ähnlich geschrieben — die Tippfehler. Grundübungen zuerst.
  select 'base', b.code, b.name_de, null::numeric,
         similarity(lower(b.name_de), suche.s) * 0.8, 'aehnlich'
    from base_exercises b, suche
   where (b.discipline is null or b.discipline = disziplin)
     and lower(btrim(b.name_de)) <> suche.s
     and similarity(lower(b.name_de), suche.s) >= grenze

  union all
  select 'uci', u.code, u.name_de, u.points,
         similarity(lower(u.name_de), suche.s) * 0.75, 'aehnlich'
    from uci_exercises u, suche
   where u.discipline = disziplin
     and lower(btrim(u.name_de)) <> suche.s
     and similarity(lower(u.name_de), suche.s) >= grenze

  order by 5 desc, 3
  limit 12;
$function$;

revoke all on function public.suggest_exercise_for_name(text, text, real) from public, anon;
grant execute on function public.suggest_exercise_for_name(text, text, real) to authenticated;

comment on function public.suggest_exercise_for_name(text, text, real) is
  'Schlägt Übungen zu einem geschriebenen Namen vor. Entscheidet NICHTS — die Wahl trifft der Trainer.';
