-- Korrektur: Der Drehscherensprung gehört doch ins Drehsprung-Dach
--
-- In 20261214_grunduebungen_fuellen.sql hatte ich 1172e „Drehscherensprung"
-- ausdrücklich AUSGESCHLOSSEN, mit der Begründung, der Name fange nur zufällig
-- mit „Dreh" an. Ruben fragte daraufhin, ob es die Übung überhaupt gibt. Beim
-- Nachsehen stellte sich heraus: Es gibt sie, und sie gehört dazu.
--
-- Zwei Belege, beide aus dem offiziellen Reglement:
--
-- 1. Die französische Fassung (Reglement/UCI-Reglement-Kunstrad-fr.txt) führt
--    die ganze Familie 1172 als „Saut pivoté" — Drehsprung:
--        1172a  Saut pivoté station latérale / assis envers guidon
--        1172b  Saut pivoté assis selle / …
--        1172c  Saut pivoté assis envers guidon / assis selle
--        1172d  Saut pivoté assis selle / station fléchie cadre
--        1172e  Saut pivoté avec ciseaux      ← „Drehsprung MIT SCHERE"
--    Der deutsche Name „Drehscherensprung" zieht das Wort zusammen und
--    verdeckt damit, dass es ein Drehsprung ist.
--
-- 2. Dieselbe Nummern-Familie (1172) wie die vier anderen.
--
-- Die Lehre daraus ist nicht „Vorsicht war falsch", sondern: Ein deutscher
-- Übungsname allein trägt die Antwort nicht immer. Bei Zweifeln hilft die
-- zweite Sprachfassung — dort steht die Struktur oft deutlicher.
--
-- Was unverändert bleibt: Das Dach fasst NICHT alles zusammen, was mit „Dreh"
-- anfängt. Es ist jetzt eine ausdrückliche Liste von Nummern-Familien, keine
-- Namenssuche mehr — damit kann kein künftiger Name mehr versehentlich
-- hineinrutschen.

insert into base_exercise_members (base_code, uci_code)
select 'B-1er-drehsprung', u.code
  from uci_exercises u
 where u.discipline = '1er'
   and substring(u.code from '^[0-9]+') in ('1172', '1173', '1174', '1175')
on conflict do nothing;
