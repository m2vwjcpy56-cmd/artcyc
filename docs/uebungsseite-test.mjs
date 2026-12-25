// Rechenregeln der Übungsseite: node docs/uebungsseite-test.mjs
import { uebungsTrainings, uebungsZahlen, zeitraumAb, imZeitraum, feedbackZuUebung } from '../src/lib/uebungsseite.js';
let n = 0, ok = 0;
const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH ' + name + '\n  ist  ' + a + '\n  soll ' + b); };
const HEUTE = new Date('2026-12-24T12:00:00');
const e = (a, m = 0, f = 0) => [...Array(a).fill('success'), ...Array(m).fill('third'), ...Array(f).fill('fail')];
const s = (id, date, entries, mehr = {}) => ({ id, exerciseId: 'u1', date, entries, ...mehr });

const alle = [s('a', '2026-06-10', e(1, 0, 3)), s('b', '2026-06-20', e(0, 1, 3)), s('c', '2026-11-10', e(3, 0, 1)), s('d', '2026-12-10', e(3, 0, 1), { withRope: true }), s('e', '2026-12-24', e(4), { created: '2026-12-24T10:00:00Z', withRope: false }),
  s('f', '2026-12-24', e(2, 0, 2), { created: '2026-12-24T16:00:00Z', withRope: true }), s('leer', '2026-12-24', []), s('block', '2026-12-24', e(0, 0, 9), { blockRunId: 'l1' }), { ...s('fremd', '2026-12-24', e(0, 0, 5)), exerciseId: 'u2' }];
const liste = uebungsTrainings(alle, 'u1');
t('neueste zuerst, am selben Tag nach Uhrzeit; ohne leere, Blöcke und andere Übungen', liste.map(x => x.session.id), ['f', 'e', 'd', 'c', 'b', 'a']);
t('nur mit Seil, nur ohne', [uebungsTrainings(alle, 'u1', true), uebungsTrainings(alle, 'u1', false)].map(l => l.map(x => x.session.id)), [['f', 'd'], ['e']]);
t('Zeiträume 28, 91 und 183 Tage', ['4w', '3m', '6m', 'total'].map(z => zeitraumAb(z, HEUTE)), ['2026-11-26', '2026-09-24', '2026-06-24', '']);
t('der erste Tag zählt mit', imZeitraum([{ date: '2026-11-26' }, { date: '2026-11-25' }], '4w', HEUTE).length, 1);
const ges = uebungsZahlen(liste, 'total', HEUTE);
t('Gesamt: Versuche, Quote, Anteile', [ges.versuche, ges.quote, ges.anteil, ges.sessions.length], [24, 54, { success: 54, third: 4, fail: 42 }, 6]);
t('Gesamt hat kein Davor', [ges.vergleichbar, ges.vorher, ges.veraenderung], [false, null, null]);
t('je Monat eine Quote', ges.verlauf.map(b => [b.key, b.success, b.total]), [['2026-06', 13, 8], ['2026-11', 75, 4], ['2026-12', 75, 12]]);
t('je Monat auch gezählt', ges.verlauf[0].anzahl, { success: 1, third: 1, fail: 6, total: 8 });
t('seit dem ersten Monat', ges.seit, { punkte: 62, monat: '2026-06' });
const vier = uebungsZahlen(liste, '4w', HEUTE);
t('4 Wochen gegen die vier davor', [vier.quote, vier.vorher, vier.veraenderung, vier.vergleichbar], [75, 75, 0, true]);
t('4 Wochen: je Woche, ab Montag', vier.verlauf.map(b => b.key), ['2026-12-07', '2026-12-21']);
t('Veränderung seit Monat nur bei Gesamt', vier.seit, null);
t('nichts davor: kein Vergleich, keine Null', (z => [z.vorher, z.veraenderung])(uebungsZahlen(liste.slice(0, 2), '4w', HEUTE)), [null, null]);
const nichts = uebungsZahlen([liste.at(-1)], '4w', HEUTE);
t('nichts im Zeitraum: keine Quote', [nichts.quote, nichts.versuche, nichts.veraenderung, nichts.verlauf, nichts.anteil.fail], [null, 0, null, [], null]);
t('ein Monat: noch keine Veränderung', uebungsZahlen(liste.slice(0, 1), 'total', HEUTE).seit, null);
t('gar nichts', [uebungsTrainings(undefined, 'u1'), uebungsZahlen([], 'total', HEUTE).quote], [[], null]);

// Feedback: eigenes und allgemeines getrennt
const kern = (x) => String(x || '').toLowerCase().replace(/\d+-fach/g, '').replace(/[^a-z ]/g, '').trim();
const ex = { id: 'u1', code: '1175b', namen: ['Drehsprung 2-fach', 'Drehsprung'], grund: 'B-dreh' };
const fb = [{ id: 1, exercise_ref: 'u1' }, { id: 2, exercise_code: '1175b' }, { id: 3, exercise_name: 'Drehsprung' }, { id: 4, exercise_name: 'Drehsprung', base_code: 'B-dreh' }, { id: 5, exercise_name: 'Sattelstand' },
  { id: 6, exercise_code: '1175b', base_code: 'B-dreh' }, { id: 7, exercise_ref: 'u9', exercise_code: '1175c', exercise_name: 'Drehsprung 3-fach', base_code: 'B-dreh' }, { id: 8, exercise_name: '' }];
t('eigenes und allgemeines, keines doppelt', (x => [x.eigene.map(f => f.id), x.allgemein.map(f => f.id)])(feedbackZuUebung(fb, ex, kern)), [[1, 2, 3, 6, 7], [4]]);
t('nur allgemeines', (x => [x.eigene.length, x.allgemein.length])(feedbackZuUebung([fb[3]], ex, kern)), [0, 1]);
t('die Grundübung selbst: es ist ihr eigenes', (x => [x.eigene.length, x.allgemein.length])(feedbackZuUebung([fb[3]], { id: 'g', code: '', namen: ['Drehsprung'], grund: 'B-dreh', istGrund: true }, kern)), [1, 0]);
t('ohne Nummer und Grundübung', (x => [x.eigene.map(f => f.id), x.allgemein])(feedbackZuUebung(fb, { id: 'x', code: '', namen: ['Sattelstand'], grund: null }, kern)), [[5], []]);
t('noch nicht geladen', feedbackZuUebung(null, ex, kern), { eigene: [], allgemein: [] });
// Abends nach der Zeitumstellung (25.10.2026) lag der erste Tag um einen daneben
t('Zeitraum über die Zeitumstellung, kurz vor Mitternacht', [zeitraumAb('3m', new Date(2026, 11, 25, 23, 30)), zeitraumAb('3m', new Date(2026, 11, 25, 0, 30)), zeitraumAb('6m', new Date(2026, 11, 25, 23, 30))], ['2026-09-25', '2026-09-25', '2026-06-25']);
console.log(ok + '/' + n + (ok === n ? ' gut' : ' — FEHLER'));
process.exit(ok === n ? 0 : 1);
