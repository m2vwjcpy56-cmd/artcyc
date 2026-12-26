// Prüft lib/statistik.js.  node docs/statistik-test.mjs
import { monateWeiter, zeitraumAb, liegtDrin, wahlAusAbfrage, abfrageAusWahl, wertungsListe, ordneUebungen } from '../src/lib/statistik.js';

let ok = 0, fehler = 0;
const ist = (was, a, b) => { if (JSON.stringify(a) === JSON.stringify(b)) ok++; else { fehler++; console.log('FALSCH ' + was + '\n  ist  ' + JSON.stringify(a) + '\n  soll ' + JSON.stringify(b)); } };

// Zeitraum
ist('Vier Zeiträume', ['m6', 'm12', 'ytd', 'all'].map(z => zeitraumAb(z, '2026-12-24')), ['2026-06-24', '2025-12-24', '2026-01-01', null]);
ist('Über den Jahreswechsel', zeitraumAb('m6', '2026-01-05'), '2025-07-05');
ist('Der erste Tag zählt mit, der davor nicht, ohne Datum nur bei „Alle“', [liegtDrin('2026-06-24', '2026-06-24'), liegtDrin('2026-06-23', '2026-06-24'), liegtDrin(null, '2026-06-24'), liegtDrin(null, null)], [true, false, false, true]);

// Adresse
ist('Hin und zurück', wahlAusAbfrage(abfrageAusWahl({ zeit: 'ytd', auswahl: 'training' })), { zeit: 'ytd', auswahl: 'training' });
ist('Nichts oder Unsinn', [wahlAusAbfrage(null), wahlAusAbfrage('zeitraum=ewig&auswahl=<b>')], Array(2).fill({ zeit: 'm6', auswahl: 'alle' }));

// Wertungen
const e = (id, date, wert, created = '1') => ({ id, date, wert, c: { date, created } });
const aelter = (a, b) => String(a.date || '').localeCompare(String(b.date || '')) || a.created.localeCompare(b.created);
const wettkaempfe = [e('w4', '2026-12-01', null), e('w3', '2026-11-28', 123.7), e('w2', '2026-07-27', 123.8), e('w1', '2026-01-10', 120)];
const programme = [e('p3', '2026-12-20', 125), e('p2', '2026-11-28', 124.3, '2'), e('p1', '2026-05-02', 125)];
const ids = (mehr) => wertungsListe({ wettkaempfe, programme, ...mehr }, aelter).map(x => x.id);
ist('Alle: ineinander, neueste zuerst, ohne Ergebnis nicht dabei', ids(), ['p3', 'p2', 'w3', 'w2', 'p1', 'w1']);
ist('Nur im Zeitraum', ids({ ab: '2026-06-24' }), ['p3', 'p2', 'w3', 'w2']);
ist('Nur Wettkämpfe, nur Programme', [ids({ auswahl: 'wettkampf' }), ids({ auswahl: 'training', ab: '2026-06-24' })], [['w3', 'w2', 'w1'], ['p3', 'p2']]);
ist('Was es ist, steht dabei', wertungsListe({ wettkaempfe, programme }, aelter).slice(1, 3).map(x => x.training), [true, false]);
ist('Nichts im Zeitraum', ids({ ab: '2027-01-01' }), []);

// Übungen
const u = (name, abzug, quote, versuche, nurFeedback) => ({ name, abzug, quote, versuche, nurFeedback });
const zeilen = [u('Standsteiger', 0.18, 65, 60), u('Drehsprung', 0.43, 45, 90), u('Lenkerstand', null, 85, 20), u('Aufgang', 0, 85, 40), u('Kehrsteiger', null, null, 0), u('Zugabe', null, 85, 40), u('Abgang', null, null, 0, true)];
const folge = (nach) => ordneUebungen(zeilen, nach).map(z => z.name);
ist('Abzug: höchster zuerst, sauber vor ohne Wertung, sonst die alte Reihenfolge', folge('abzug'), ['Drehsprung', 'Standsteiger', 'Aufgang', 'Lenkerstand', 'Kehrsteiger', 'Zugabe', 'Abgang']);
ist('Training: Quote, dann Versuche, dann Name, ohne Versuche ans Ende', folge('training'), ['Aufgang', 'Zugabe', 'Lenkerstand', 'Standsteiger', 'Drehsprung', 'Kehrsteiger', 'Abgang']);
ist('0 % steht vor „nie versucht“', ordneUebungen([u('a', null, null, 0), u('b', null, 0, 5)], 'training').map(z => z.name), ['b', 'a']);
ist('Name, nur Feedback bleibt unten', folge('name'), ['Aufgang', 'Drehsprung', 'Kehrsteiger', 'Lenkerstand', 'Standsteiger', 'Zugabe', 'Abgang']);
ist('Die Vorlage bleibt, wie sie war', zeilen[0].name, 'Standsteiger');

// Den 31. gibt es nicht in jedem Monat
ist('Sechs Monate vor dem 31.08.', zeitraumAb('m6', '2026-08-31'), '2026-02-28');
ist('Monate weiter', [monateWeiter('2026-12-31', 2), monateWeiter('2024-02-29', -12), monateWeiter('2026-11-15', 2)], ['2027-02-28', '2023-02-28', '2027-01-15']);
console.log(`${ok} geprüft, ${fehler} falsch`);
process.exit(fehler ? 1 : 0);
