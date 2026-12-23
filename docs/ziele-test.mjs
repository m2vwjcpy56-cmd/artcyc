// node docs/ziele-test.mjs — zwei Ziele je Übung (mit/ohne Seil), ohne Browser.
import { zieleJeUebung, freierSeilPlatz, zielFuerZeile, zielPlatz, zielSessions } from '../src/lib/ziele.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const g = (id, rope, extra = {}) => ({ id, exercise_id: 'E', stage: 'einzeln', rope, achieved_at: null, ...extra });
const ids = (l) => l.map(x => x.id).join('');
const seil = { has_rope_variant: true }, ohneVariante = { has_rope_variant: false };

t('Platz: fehlend und null sind egal', zielPlatz({}) === null && zielPlatz({ rope: null }) === null);
t('Platz: false ist nicht egal', zielPlatz({ rope: false }) === false && zielPlatz({ rope: true }) === true);

t('leer', zieleJeUebung(null, 'E').length === 0);
t('Reihenfolge egal, mit, ohne', ids(zieleJeUebung([g('o', false), g('m', true), g('e', null)], 'E')) === 'emo');
t('andere Übung und andere Stufe bleiben draußen',
  !zieleJeUebung([g('x', null, { exercise_id: 'F' }), g('y', true, { stage: 'ablauf' })], 'E').length);
t('alte Ziele ohne Stufe zählen mit', ids(zieleJeUebung([g('a', null, { stage: null })], 'E')) === 'a');
t('offen schlägt erreicht', ids(zieleJeUebung([g('alt', true, { achieved_at: '2026-12-01' }), g('neu', true)], 'E')) === 'neu');
t('sonst das zuletzt erreichte',
  ids(zieleJeUebung([g('a', true, { achieved_at: '2026-10-01' }), g('b', true, { achieved_at: '2026-12-01' })], 'E')) === 'b');
t('erreicht auf einem Platz verdrängt keinen anderen',
  ids(zieleJeUebung([g('m', true, { achieved_at: '2026-12-01' }), g('o', false)], 'E')) === 'mo');

t('frei: zuerst mit Seil', freierSeilPlatz([]) === true && freierSeilPlatz([g('e', null)]) === true);
t('frei: false ist ein Platz', freierSeilPlatz([g('m', true)]) === false);
t('frei: nichts mehr', freierSeilPlatz([g('m', true), g('o', false)]) === undefined);

const alle = [g('e', null), g('m', true), g('o', false)];
t('Zeile: eigenes Ziel vor egal', zielFuerZeile(alle, seil, true).id === 'm' && zielFuerZeile(alle, seil, false).id === 'o');
t('Zeile: sonst egal', zielFuerZeile([g('e', null), g('m', true)], seil, false).id === 'e');
t('Zeile: nie das der anderen', zielFuerZeile([g('m', true)], seil, false) === null);
t('Zeile ohne Seil-Angabe gilt als ohne', zielFuerZeile(alle, seil, undefined).id === 'o');
t('Übung ohne Seil-Variante nimmt, was da ist', zielFuerZeile([g('m', true)], ohneVariante, false).id === 'm'
  && zielFuerZeile([], ohneVariante, false) === null);

const s = [{ exerciseId: 'E', withRope: true }, { exerciseId: 'E', withRope: false }, { exerciseId: 'E', withRope: null },
  { exerciseId: 'E' }, { exerciseId: 'F', withRope: true }];
t('Trainings: egal nimmt alle der Übung', zielSessions(s, 'E', null).length === 4);
t('Trainings: ohne Angabe zählt nicht als ohne Seil',
  zielSessions(s, 'E', true).length === 1 && zielSessions(s, 'E', false).length === 1);
console.log(ok + '/' + n + ' bestanden'); process.exit(ok === n ? 0 : 1);
