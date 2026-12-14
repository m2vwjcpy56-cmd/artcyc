-- Grundübungen befüllen (14.12.2026) — zwei Wege, siehe
-- 20261214_grunduebungen.sql für das Warum.
--
-- 1. 'ausfuehrung' automatisch: Alles, was sich nur in HR. / R. / S / 8
--    unterscheidet, ist dieselbe Übung anders gefahren. Das steht so im
--    Namen und ist damit ableitbar — 316 Grundübungen über 697 Nummern.
--
-- 2. 'dach' von Hand: „Drehsprung" ist Trainersprache für eine ganze Familie
--    und steht nirgends im Reglement. Das kann kein Automat finden.
--
-- Beide Wege sind wiederholbar (on conflict do nothing): die Migration darf
-- zweimal laufen, ohne Doppelte anzulegen.

-- --- 1. Ausführungs-Varianten -------------------------------------------

insert into base_exercises (code, name_de, discipline, kind)
select
  -- Der Code muss stabil und lesbar sein. Umlaute werden ausgeschrieben,
  -- nicht weggeworfen: 'kehrlenkerstuetzen' ist noch lesbar, 'kehrlenkerst-tzen'
  -- nicht. Danach wird alles Übrige zu einem Bindestrich.
  'B-' || lower(x.discipline) || '-' ||
    trim(both '-' from regexp_replace(
      translate(lower(x.stamm), 'äöüß', 'aou') || '',
      '[^a-z0-9]+', '-', 'g')),
  x.stamm, x.discipline, 'ausfuehrung'
from (
  select regexp_replace(name_de, '\s+(HR\.|R\.|S|8)$', '') as stamm,
         discipline, count(*) as n
    from uci_exercises
   where name_de ~ '\s(HR\.|R\.|S|8)$'
   group by 1, 2
  having count(*) > 1
) x
on conflict (code) do nothing;

-- Zuordnung dazu: jede Nummer, deren Name nach dem Abschneiden der Endung
-- auf den Stamm passt.
insert into base_exercise_members (base_code, uci_code)
select b.code, u.code
  from uci_exercises u
  join base_exercises b
    on b.kind = 'ausfuehrung'
   and b.discipline = u.discipline
   and b.name_de = regexp_replace(u.name_de, '\s+(HR\.|R\.|S|8)$', '')
 where u.name_de ~ '\s(HR\.|R\.|S|8)$'
on conflict do nothing;

-- --- 2. Das Dach „Drehsprung" --------------------------------------------
--
-- 53 von 173 Rückmeldungen hängen an diesem einen Wort. Dazu gehören die
-- Drehsprung-Übergänge (1172–1174) UND die freien Drehsprünge (1175a–e).
--
-- ⚠️ NICHT dabei: 1172e „Drehscherensprung". Der Name fängt zwar mit „Dreh"
-- an, ist aber eine andere Übung — genau die Sorte Beinahe-Treffer, an der
-- eine automatische Zuordnung Daten zerstört hätte.
insert into base_exercises (code, name_de, name_en, discipline, kind)
values ('B-1er-drehsprung', 'Drehsprung', 'Twist jump', '1er', 'dach')
on conflict (code) do nothing;

insert into base_exercise_members (base_code, uci_code)
select 'B-1er-drehsprung', u.code
  from uci_exercises u
 where u.discipline = '1er'
   and u.name_de like 'Drehsprung %'      -- Leerzeichen: schließt „Drehscherensprung" aus
on conflict do nothing;
