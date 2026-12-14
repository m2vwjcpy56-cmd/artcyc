-- Vorschlags-Funktion, zweiter Anlauf: Disziplin ist OPTIONAL (14.12.2026)
--
-- Der erste Entwurf verlangte eine Disziplin und nahm '1er' als Vorgabe.
-- Beim Durchspielen mit Rubens echten Namen fiel auf, warum das nicht trägt:
--
--   „Lenkerstaddrehung" (9 Rückmeldungen, offensichtlicher Tippfehler) fand
--   NICHTS — nicht wegen des Tippfehlers (Ähnlichkeit zu
--   „Lenkerstanddrehung" ist 0,76, weit über jeder Grenze), sondern weil die
--   Übung eine 2er-Übung ist und die Funktion im 1er suchte.
--
-- Dazu kommt: `athletes.discipline` ist bei ALLEN 17 Sportlern mit
-- Rückmeldungen leer. Eine Funktion, die eine Disziplin braucht, hätte bei
-- genau den Daten versagt, für die sie gebaut wurde.
--
-- Deshalb: `disziplin => null` sucht über alle Disziplinen, und die Antwort
-- trägt die Disziplin mit. Der Trainer sieht dann „Lenkerstanddrehung (2er)"
-- und kann entscheiden — statt gar nichts zu sehen.

drop function if exists public.suggest_exercise_for_name(text, text, real);

create or replace function public.suggest_exercise_for_name(
  suchname  text,
  disziplin text default null,
  grenze    real default 0.4
)
returns table (
  art        text,      -- 'base' (Grundübung) | 'uci' (Reglement-Nummer)
  code       text,
  name       text,
  discipline text,
  punkte     numeric,
  guete      real,
  grund      text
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
  select 'base', b.code, b.name_de, b.discipline, null::numeric, 1.0::real, 'grundexakt'
    from base_exercises b, suche
   where lower(btrim(b.name_de)) = suche.s
     and (disziplin is null or b.discipline is null or b.discipline = disziplin)

  union all
  -- 2. Reglement-Übung, wortgleich
  select 'uci', u.code, u.name_de, u.discipline, u.points, 0.99::real, 'exakt'
    from uci_exercises u, suche
   where lower(btrim(u.name_de)) = suche.s
     and (disziplin is null or u.discipline = disziplin)

  union all
  -- 3. Reglement-Übung, die so anfängt („Lenkerhandstand" → „… HR./R./S/8")
  select 'uci', u.code, u.name_de, u.discipline, u.points, 0.9::real, 'anfang'
    from uci_exercises u, suche
   where (disziplin is null or u.discipline = disziplin)
     and suche.s <> ''
     and lower(btrim(u.name_de)) like suche.s || ' %'

  union all
  -- 4. Ähnlich geschrieben — die Tippfehler. Grundübungen zuerst.
  select 'base', b.code, b.name_de, b.discipline, null::numeric,
         similarity(lower(b.name_de), suche.s) * 0.8, 'aehnlich'
    from base_exercises b, suche
   where (disziplin is null or b.discipline is null or b.discipline = disziplin)
     and lower(btrim(b.name_de)) <> suche.s
     and similarity(lower(b.name_de), suche.s) >= grenze

  union all
  select 'uci', u.code, u.name_de, u.discipline, u.points,
         similarity(lower(u.name_de), suche.s) * 0.75, 'aehnlich'
    from uci_exercises u, suche
   where (disziplin is null or u.discipline = disziplin)
     and lower(btrim(u.name_de)) <> suche.s
     and similarity(lower(u.name_de), suche.s) >= grenze

  order by 6 desc, 3
  limit 12;
$function$;

revoke all on function public.suggest_exercise_for_name(text, text, real) from public, anon;
grant execute on function public.suggest_exercise_for_name(text, text, real) to authenticated;

comment on function public.suggest_exercise_for_name(text, text, real) is
  'Schlägt Übungen zu einem geschriebenen Namen vor, über alle Disziplinen wenn keine angegeben ist. Entscheidet NICHTS — die Wahl trifft der Trainer.';
