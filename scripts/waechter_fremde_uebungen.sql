-- Täglicher Wächter: Trainings und Ziele an der Übung eines anderen Kontos. Liest nur und läuft
-- auch, solange 20261224_training_an_eigene_uebung.sql noch nicht eingespielt ist.
-- Meldung, wenn trainings_fremd oder ziele_fremd nicht 0 ist: Vor dem Einspielen ist das ein neuer
-- Fall, danach hat der tägliche Lauf ihn liegen gelassen.
--   warten            jünger als zwei Tage, holt der Lauf noch
--   im_papierkorb     Nur zur Kenntnis: Der Sportler hat seine eigene Übung dieser Nummer in den
--                     Papierkorb gelegt. Der Lauf legt keine neue an.
--   ziel_belegt       Nur zur Kenntnis: An der eigenen Übung gibt es schon ein offenes Ziel.
--   sportler_neu      Sportler mit Konto, für die in den letzten sieben Tagen an einer fremden Übung
--                     eingetragen wurde und das noch dort steht. Nach dem Einspielen sagt
--                     waechter_umgehaengt.sql mehr.
--   ohne_konto_dritter  Sportler ohne Konto und Teams an Übungen, die weder dem Anleger noch einem Trainer gehören
with alle as (
  select 'training' as art, s.id, s.date as tag, s.created_at, s.athlete_id, s.exercise_id, null::text as stage, null::boolean as rope
    from sessions s where s.deleted_at is null
  union all
  select 'ziel', g.id, null, g.created_at, g.athlete_id, g.exercise_id, case when g.achieved_at is null then g.stage end, g.rope
    from goals g where g.deleted_at is null
), fremd as (
  select l.*, a.auth_user_id as konto,
         coalesce(l.created_at, '-infinity') > now() - interval '2 days' or coalesce(l.tag, '-infinity') > current_date - 3 as wartet,
         (select case when bool_or(e2.deleted_at is null) then 'da' else 'korb' end from exercises e2
           where e2.owner_id = a.auth_user_id and (e2.athlete_id is null or e2.athlete_id = a.id)
             and case when btrim(coalesce(e.uci_code, '')) <> '' then lower(btrim(e2.uci_code)) = lower(btrim(e.uci_code))
                      when e.base_code is not null then e2.base_code = e.base_code
                      else btrim(coalesce(e2.uci_code, '')) = '' and e2.base_code is null and lower(btrim(e2.name)) = lower(btrim(e.name)) end
          having count(*) > 0) as eigene,
         l.stage is not null and exists (
           select 1 from goals g join exercises e2 on e2.id = g.exercise_id
            where g.athlete_id = l.athlete_id and g.id <> l.id and g.deleted_at is null and g.achieved_at is null
              and g.stage = l.stage and g.rope is not distinct from l.rope and e2.owner_id = a.auth_user_id
              and (lower(btrim(e2.uci_code)) = lower(btrim(e.uci_code)) or e2.base_code = e.base_code)) as belegt
    from alle l join athletes a on a.id = l.athlete_id join exercises e on e.id = l.exercise_id
   where a.type is distinct from 'team' and e.owner_id <> a.auth_user_id
)
select
  count(*) filter (where art = 'training' and not wartet and eigene is distinct from 'korb') as trainings_fremd,
  count(*) filter (where art = 'ziel' and not wartet and eigene is distinct from 'korb' and not belegt) as ziele_fremd,
  count(*) filter (where wartet) as warten,
  count(*) filter (where not wartet and eigene = 'korb') as im_papierkorb,
  count(*) filter (where not wartet and eigene is distinct from 'korb' and belegt) as ziel_belegt,
  count(distinct athlete_id) filter (where created_at > now() - interval '7 days') as sportler_neu,
  (select count(*) from alle l join athletes a on a.id = l.athlete_id join exercises e on e.id = l.exercise_id
    where (a.auth_user_id is null or a.type = 'team') and e.owner_id is distinct from a.created_by_coach_id and e.owner_id is distinct from a.auth_user_id
      and not exists (select 1 from athlete_coaches c where c.athlete_id = a.id and c.coach_id = e.owner_id)) as ohne_konto_dritter
from fremd
