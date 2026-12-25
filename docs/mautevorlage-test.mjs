// node docs/mautevorlage-test.mjs — die ausgefüllte Vorlage: jeder Wettkampf mit seinen Punkten, und was die Vorlage nicht kann, wird genannt.
// Dieselben Fälle prüft das iPhone in MauteSelfCheck.swift (Fall 11 bis 14).
import { readFileSync } from 'node:fs';
import { abweichungen, fillMauteTemplateBytes, fuerExport, layoutMaute, tabellenZeilen } from '../src/lib/mauteExport.js';
import { competitionsFromCells, programSnapshot, readLocalCells, splitName, wertungAus } from '../src/lib/mauteImport.js';
import { compFinalScore } from '../src/lib/wertung.js';
import { runde } from '../src/lib/zahl.js';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

const vorlage = readFileSync(new URL('../public/wettkampfstatistik-vorlage.xlsm', import.meta.url));
const ue = (code, name, points) => ({ code, name, points });
const A = ue('1103a', 'A', 5.7), B = ue('1124c', 'B', 8.8), C = ue('1237a', 'C', 4.4);
const wk = (name, date, exercises, mehr) => ({ name, date, kampfgerichte: 2, exercises, table1: exercises.map(() => ({})), table2: exercises.map(() => ({})), ...mehr });
const app = (comps) => comps.map(c => compFinalScore({ exercises: c.exercises }, c));
const zellen = (comps) => readLocalCells(fillMauteTemplateBytes(vorlage, { competitions: comps }));
/** Name und Ergebnis, wie es im Blatt steht, dann wie es der eigene Import liest, dazu seine Übungen. */
const datei = (comps) => { const z = zellen(comps), w = competitionsFromCells(z);
  return { blatt: ['J64', 'S64'].slice(0, comps.length).map(r => Number(z[r])), import: w.map(x => compFinalScore({ exercises: programSnapshot(x) }, wertungAus(x))), uebungen: w.map(x => x.exercises.map(e => [e.code, e.points])) }; };
const gleich = (name, comps, uebungen) => { const d = datei(comps), soll = app(comps); t(`${name}: im Blatt wie in der App`, d.blatt, soll); t(`${name}: der Import liest es genauso zurück`, [d.import, d.uebungen], [soll, uebungen]); t(`${name}: kein Hinweis`, abweichungen(comps), []); };

{
  const comps = [wk('2025', '2025-05-01', [A, ue('1124c', 'B', 8.4), C], { table1: [{}, { cross: 2 }, {}] }), wk('2026', '2026-05-01', [A, B, C], { table1: [{}, { schwPct: 50 }, {}], table2: [{ bar: 1 }, {}, {}] })];
  gleich('Punkte ändern sich zwischen zwei Jahren', comps, [[['1103a', 5.7], ['1124c', 8.4], ['1237a', 4.4]], [['1103a', 5.7], ['1124c', 8.8], ['1237a', 4.4]]]);
  const L = layoutMaute(comps);
  t('… die neuen Punkte stehen in der Zweitzeile', L.rows.map(r => [r.row, r.ex.points]), [[4, 5.7], [6, 8.4], [7, 8.8], [8, 4.4]]);
  t('… und der Hinweis nennt sie', L.replaced, [{ pos: 2, from: 'B (8,4)', to: 'B (8,8)', since: '2026' }]);
}
gleich('ohne und mit Nummer im selben Programm', [wk('X', '2026-05-01', [ue(undefined, 'B', 8.8), B, C], { table1: [{ cross: 1 }, { bar: 1 }, {}] })], [[[null, 8.8], ['1124c', 8.8], ['1237a', 4.4]]]);
gleich('zweimal dieselbe Nummer', [wk('X', '2026-05-01', [B, C, B], { table1: [{ cross: 1 }, {}, { schwPct: 100 }] })], [[['1124c', 8.8], ['1237a', 4.4], ['1124c', 8.8]]]);
gleich('… auch wenn beide dieselbe Kennung tragen', [wk('X', '2026-05-01', [{ ...B, id: 'b' }, { ...C, id: 'c' }, { ...B, id: 'b' }], { table1: [{ exerciseId: 'b', cross: 1 }, { exerciseId: 'c' }, { exerciseId: 'b', schwPct: 100 }] })], [[['1124c', 8.8], ['1237a', 4.4], ['1124c', 8.8]]]);
gleich('… auch wenn nur die zweite Bogenzeile eine trägt', [wk('X', '2026-05-01', [{ ...B, id: 'b' }, { ...C, id: 'c' }, { ...B, id: 'b' }], { table1: [{ cross: 1 }, null, { exerciseId: 'b', bar: 1 }], table2: [null, {}, { exerciseId: 'b', wave: 1 }] })], [[['1124c', 8.8], ['1237a', 4.4], ['1124c', 8.8]]]);
gleich('mal mit, mal ohne Nummer erfasst', [wk('1', '2026-04-01', [A, B]), wk('2', '2026-05-01', [A, ue(undefined, ' b.', 8.8)], { table1: [{}, { wave: 1 }] })], [[['1103a', 5.7], ['1124c', 8.8]], [['1103a', 5.7], ['1124c', 8.8]]]);
t('… und das ist eine Zeile', layoutMaute([wk('1', '2026-04-01', [A, B]), wk('2', '2026-05-01', [A, ue(undefined, ' b.', 8.8)])]).rows.length, 2);
t('zwei Nummern mit gleichem Namen bleiben getrennt', layoutMaute([wk('1', '2026-04-01', [B, ue('1125c', 'B', 8.8)]), wk('2', '2026-05-01', [ue(undefined, 'B', 8.8)])]).rows.length, 3);
gleich('ohne Nummer und ohne Namen', [wk('X', '2026-05-01', [A, ue(undefined, '', 3)], { table1: [{}, { cross: 1 }] })], [[['1103a', 5.7], [null, 3]]]);
{
  // Was die Vorlage nicht kann, steht mit beiden Zahlen da.
  const nenne = (...c) => abweichungen(c).map(x => [x.name, x.app, x.blatt]);
  t('nur ein Kampfgericht wertet auf', nenne(wk('X', '2026-05-01', [A, B], { table1: [{}, { taktischePunkte: 9.8 }], table2: [{ bar: 1 }, {}] })), [['X', 14.5, 15]]);
  t('beide werten gleich auf: kein Hinweis', nenne(wk('X', '2026-05-01', [A, B], { table1: [{}, { taktischePunkte: 9.8 }], table2: [{ bar: 1 }, { taktischePunkte: 9.8 }] })), []);
  t('pauschaler Abzug', nenne(wk('X', '2026-05-01', [A, B], { t1_schwierigkeit: 3, table1: [{}, { cross: 1 }], table2: [{ bar: 1 }, {}] })), [['X', 12.4, 13.9]]);
  t('kein Bogen, nur das Endergebnis; und auch das nicht', nenne(wk('X', '2026-05-01', [A, B], { table1: [], table2: [], pdf_ref: { endergebnis: 11.2 } }), wk('Y', '2026-06-01', [A, B], { table1: [], table2: [] }), wk('Z', '2026-07-01', [A, B])), [['X', 11.2, 14.5], ['Y', null, 14.5]]);
  t('das Runden je Kampfgericht zählt nicht', nenne(wk('X', '2026-05-01', [ue('1103a', 'A', 5.55)], { kampfgerichte: 3, table1: [{ schwPct: 10 }], table2: [{ schwPct: 10 }], table3: [{ schwPct: 10 }] })), []);
}
{
  // Kein Platz mehr: genannt in jedem Format, und das Ergebnis im Blatt ist dann ein anderes.
  const viele = wk('Lang', '2026-05-01', Array.from({ length: 60 }, (_, i) => ue(1000 + i + 'a', 'Ü' + i, 5)));
  t('60 Übungen, 59 Zeilen', [layoutMaute([viele]).dropped, layoutMaute([viele], Infinity).dropped], [[{ name: 'Ü59', comps: ['Lang'] }], [{ name: 'Ü59', comps: ['Lang'] }]]);
  t('… und das andere Ergebnis steht da', abweichungen([viele]).map(x => [x.app, x.blatt]), [[300, 295]]);
  const jahr = (j) => wk('Jahr ' + j, `202${j}-05-01`, Array.from({ length: 30 }, (_, i) => ue(1000 + i + 'a', 'Ü' + i, 5 + j / 10)));
  t('drei Jahre mit lauter neuen Punkten', [layoutMaute([jahr(4), jahr(5), jahr(6)]).rows.length, layoutMaute([jahr(4), jahr(5), jahr(6)]).dropped.length, layoutMaute([jahr(4), jahr(5), jahr(6)]).dropped[0]], [59, 31, { name: 'Ü29 (5,5)', comps: ['Jahr 5'] }]);
}

// ── Fälle vom 25.12.2026, mit derselben Eingabe am iPhone (MauteSelfCheck.swift) ──
// `fall` nennt Zellen, dann App gegen Blatt gegen Wiedereinlesen. `anders`: der eine Fall, in dem die Vorlage es nicht kann.
const fall = (name, comps, soll, { ergebnis, blatt = ergebnis, anders = false } = {}) => {
  const z = zellen(comps); t(name, Object.fromEntries(Object.keys(soll).map(r => [r, z[r] ?? null])), soll);
  if (ergebnis) { const d = datei(comps); t(`${name}: App, Blatt, Import`, [app(comps), d.blatt, d.import], [ergebnis, blatt, blatt.map(x => runde(x))]); t(`${name}: Hinweis`, abweichungen(comps).length > 0, anders); }
};
const eins = (exercises, table1, table2 = exercises.map(() => ({})), mehr) => [wk('X', '2026-05-01', exercises, { table1, table2, ...mehr })];
{
  // 1. nr ist als Zahl der Listenplatz, die Nummer steht in code
  const platz = (...l) => l.map((e, i) => ({ nr: i + 1, ...e })), D = ue('1237a', 'D', 5.7);
  fall('1: Übungsnummer statt Listenplatz', eins(platz(A, B), [{ cross: 1 }, {}]), { A4: '1103a. A', A6: '1124c. B' }, { ergebnis: [14.4] });
  t('1: … und so kommt sie zurück', datei(eins(platz(A, B), [{ cross: 1 }, {}])).uebungen, [[['1103a', 5.7], ['1124c', 8.8]]]);
  const ersetzt = [wk('1', '2026-04-01', platz(A, B)), wk('2', '2026-05-01', platz(D, B), { table1: [{ bar: 1 }, {}] })];
  fall('1: ersetzte Übung mit gleichen Punkten hat ihre eigene Zeile', ersetzt, { A5: '1237a. D', C4: '1', C5: '0', L4: '0', L5: '1', P4: null, P5: '1' }, { ergebnis: [14.5, 14] });
  t('1: … und wird genannt', layoutMaute(ersetzt).replaced, [{ pos: 1, from: 'A', to: 'D', since: '2' }]);
  const getauscht = [wk('1', '2026-04-01', platz(A, B)), wk('2', '2026-05-01', platz(B, A), { table1: [{ cross: 1 }, {}] })];
  fall('1: nur die Reihenfolge getauscht', getauscht, { A4: '1103a. A', A6: '1124c. B', N4: null, N6: '1' }, { ergebnis: [14.5, 14.4] });
  t('1: … zwei Zeilen', layoutMaute(getauscht).rows.length, 2);
  const text = (nr, name, points) => ({ nr, name, points }), gemischt = [wk('1', '2026-04-01', platz(A, B)), wk('2', '2026-05-01', [A, B]), wk('3', '2026-06-01', [text('1103a', 'A', 5.7), text('1124c', 'B', 8.8)])];
  t('1: ein Wettkampf mit Platz, einer ohne, einer mit der Nummer in nr: zwei Zeilen', layoutMaute(gemischt).rows.map(r => [r.row, r.ex.nr]), [[4, '1103a'], [6, '1124c']]);
  fall('1: ohne Nummer bleibt der Name', eins([{ nr: 1, code: '', name: 'Frei', points: 3 }, { nr: 2, name: 'Andere', points: 4 }], [{}, {}]), { A4: '1. Frei', A6: '2. Andere' }, { ergebnis: [7] });
}
{
  // 2. Zeichen ohne eigene Zeile; Abgewähltes zählt nicht
  const leer = ue('', '', 0), ein = { cross: 1 };
  fall('2: Kreuz hinter der letzten Übung', eins([A], [{}, ein]), { E4: '1' }, { ergebnis: [5.6] });
  fall('2: abgewählter Randabzug', eins([A], [{}, { edge: 'post', cross: 1, included: false }]), { E4: null }, { ergebnis: [5.7] });
  fall('2: abgewählter Randabzug vorn', eins([A], [{}, { edge: 'pre', cross: 1, included: false }]), { E4: null }, { ergebnis: [5.7] });
  fall('2: Randabzug, letzte Programmzeile leer', eins([A, leer], [{}, {}, { edge: 'post', cross: 1 }]), { E4: '1' }, { ergebnis: [5.6] });
  fall('2: Randabzug vorn, erste Programmzeile leer', eins([leer, A, B], [{}, {}, {}, { edge: 'pre', cross: 1 }]), { A6: '1103a. A', E6: '1', E8: null }, { ergebnis: [14.4] });
  fall('2: Kreuz auf der leeren Programmzeile', eins([A, leer, B], [{}, ein, {}]), { E4: null, E8: '1' }, { ergebnis: [14.4] });
  fall('2: abgewählte Zeile mit Aufwertung', eins([A], [{ included: false, taktischePunkte: 6.7, cross: 3, schwPct: 50 }], []), { D4: '1', E4: null, J4: null }, { ergebnis: [6.7] });
  fall('2: Randabzug auf dem Platz einer Übung', eins([A, B], [{}, { edge: 'post', cross: 1 }]), { E4: null, E6: '1' }, { ergebnis: [14.4] });
  // Was keinen Platz im Blatt hat, wird nicht zu einer anderen Übung gezählt.
  const viele = wk('Lang', '2026-05-01', Array.from({ length: 60 }, (_, i) => ue(1000 + i + 'a', 'Ü' + i, 5)), { table1: [...Array.from({ length: 60 }, (_, i) => (i === 59 ? { bar: 1 } : {})), { edge: 'post', cross: 1 }] });
  t('2: Übung ohne Platz: ihr Strich fehlt, der Randabzug steht bei der letzten mit Zeile', [[...Array(59).keys()].reduce((s, i) => s + (Number(zellen([viele])['G' + (4 + i)]) || 0), 0), zellen([viele]).E61], [0, '1']);
}
// 3. Eine Bogenzeile gehört zu ihrem Platz, egal welche Kennung oder Nummer sie trägt
fall('3: Kennung einer anderen Übung', eins([{ ...A, id: 'a' }, { ...B, id: 'b' }], [{ exerciseId: 'b', schwPct: 50 }, { exerciseId: 'a' }]), { J4: '1', J6: null }, { ergebnis: [13.08], blatt: [13.075] });
fall('3: Nummer einer anderen Übung', eins([A, B], [{ code: '1124c', schwPct: 50 }, { code: '1103a' }]), { J4: '1', J6: null }, { ergebnis: [13.08], blatt: [13.075] });
// 4. Alle Randzeilen, nicht nur die erste
fall('4: zwei Abzüge am selben Rand', eins([A], [{}, { edge: 'pre', cross: 1 }, { edge: 'pre', bar: 1 }]), { E4: '1', G4: '1' }, { ergebnis: [5.1] });
{
  // 5. Der Name im Blatt ist nie leer, und jeder Wettkampf kommt wieder zurück
  const kopf = (name, kind) => { const z = zellen([wk(name, '2026-05-01', [A], { kind, table1: [{ cross: 1 }] })]); return [z.E1, ...competitionsFromCells(z).map(w => w.name)]; };
  t('5: Name im Blatt und nach dem Einlesen', ['', '   ', null, 'Ort:', ' Ort: ', 'Pokal · 01.05.2026', ' Pokal · 1.5.26 ', 'Ort: · 01.05.26', 'Wettkampf 2', 'Pokal', '· 01.05.2026', 'Pokal  ·  1.5.26', 'A · B'].map(x => kopf(x)),
    ['Wettkampf', 'Wettkampf', 'Wettkampf', 'Wettkampf', 'Wettkampf', 'Pokal', 'Pokal', 'Wettkampf', 'Wettkampf 2', 'Pokal', 'Wettkampf', 'Pokal', 'A · B'].map(x => [x, x]));
  t('5: Trainings-Durchlauf ohne Namen', ['', 'Datum/Ort:', 'Kür · 01.05.26'].map(x => kopf(x, 'training')), [['Training', 'Training'], ['Training', 'Training'], ['Kür', 'Kür']]);
  const ohneTag = (table1) => competitionsFromCells(zellen([wk('Wettkampf 2', null, [A], { table1 })])).map(w => w.name);
  t('5: „Wettkampf 2“ ohne Datum: mit Zeichen gelesen, ohne ist es ein leerer Block', [ohneTag([{ cross: 1 }]), ohneTag([{}])], [['Wettkampf 2'], []]);
  t('5: leere Blöcke der Vorlage bleiben weg', competitionsFromCells(zellen([wk('A', '2026-04-01', [A]), wk('B', '2026-05-01', [A])])).length, 2);
}
// 6. Fehlt einem Kampfgericht die Zeile, gibt es keinen Zuschlag
fall('6: unter dem Programmwert, beim anderen keine Zeile', eins([A, B], [{ taktischePunkte: 5 }, { cross: 1 }], [null, { cross: 1 }]), { D4: '0' }, { ergebnis: [13.95], blatt: [14.3], anders: true });
fall('6: echte Aufwertung, beim anderen keine Zeile', eins([A], [{ taktischePunkte: 6.7, cross: 1 }], []), { D4: '1' }, { ergebnis: [6.6] });
{
  // 7. Mit Nummer der Name aus dem Reglement, auch ohne verknüpftes Programm; ohne Nummer der gespeicherte
  const reglement = (e) => ({ '1103a': 'Reitsitz' })[e.code] || e.name, kopie = [{ nr: 1, ...ue('1103a', 'Vorige A', 5.7) }, ue('1124c', 'B', 8.8), ue('', 'Freie', 3)];
  const c = { name: 'X', date: '2026-05-01', kampfgerichte: 1, table1: [{ cross: 1 }, {}, {}], pdf_ref: { program_snapshot: kopie } }, davor = JSON.stringify(c);
  const mit = (program_id) => fuerExport([{ ...c, program_id }], new Map([['p', { id: 'p', name: 'Kür', exercises: [] }]]), reglement);
  for (const id of ['p', null]) fall(`7: Name aus dem Reglement (${id ? 'mit' : 'ohne'} Programm)`, mit(id), { A4: '1103a. Reitsitz', A6: '1124c. B', A8: '3. Freie' }, { ergebnis: [17.3] });
  t('7: die gespeicherten Daten bleiben', JSON.stringify(c), davor);
}
{
  // 8 und 9. Welche Übungen ein Wettkampf hat, wenn nur der Bogen sie kennt
  const zeilen = [{ ...A, cross: 1 }, B], von = (c) => fuerExport([{ name: 'X', date: '2026-05-01', kampfgerichte: 2, ...c }], new Map([['leer', { id: 'leer', name: 'Leer', exercises: [] }]]), e => e.name);
  fall('8: Übungen nur auf Bogen 3', von({ kampfgerichte: 3, table1: [], table2: [], table3: [zeilen[0]] }), { A4: '1103a. A', E4: '1' }, { ergebnis: [5.63], blatt: [5.633] });
  fall('8: Übungen nur auf Bogen 4', von({ kampfgerichte: 4, table1: [], table2: null, table3: [], table4: [zeilen[0]] }), { A4: '1103a. A', E4: '1' }, { ergebnis: [5.65] });
  fall('9: leeres Programm, Übungen auf dem Bogen', von({ program_id: 'leer', table1: zeilen, table2: [{}, {}] }), { A4: '1103a. A', A6: '1124c. B', E4: '1' }, { ergebnis: [14.4] });
  const kahl = von({ program_id: 'leer', table1: [{ cross: 1 }] }), ende = von({ program_id: 'leer', table1: [{ cross: 1 }], pdf_ref: { endergebnis: 50 } });
  t('9: ohne Übungen kein Ergebnis oder das eingetragene, mit Hinweis', [...abweichungen(kahl), ...abweichungen(ende)].map(x => [x.app, x.blatt]), [[null, 0], [50, 0]]);
}
{
  // 11. Unter dem Programmwert gibt es keinen Zuschlag. Die einzige bewusste Ausnahme von „Blatt wie App“
  fall('11: beide erkennen 5 statt 5,7 an', eins([A], [{ taktischePunkte: 5 }], [{ taktischePunkte: 5 }]), { D4: '0' }, { ergebnis: [5], blatt: [5.7], anders: true });
  t('11: … mit beiden Zahlen im Hinweis', abweichungen(eins([A], [{ taktischePunkte: 5 }], [{ taktischePunkte: 5 }])).map(x => [x.app, x.blatt]), [[5, 5.7]]);
  t('11: ein negativer Zuschlag im Blatt zählt beim Einlesen nicht', competitionsFromCells({ C3: 'i.P.', E1: 'X 01.05.2026', A4: '1103a. A', B4: '5.7', C4: '1', D4: '-0.7' }).map(w => wertungAus(w).table1[0].taktischePunkte), [null]);
}
{
  // Dieselbe Übung ohne Nummer, nur anders geschrieben: Punkt davor, Umlaut als ein Zeichen oder als zwei.
  const zwei = (a, b) => layoutMaute([wk('1', '2026-04-01', [ue('', a, 5)]), wk('2', '2026-05-01', [ue('', b, 5)])]).rows.length;
  t('gleicher Name, anders geschrieben: eine Zeile', [zwei('A', '.A'), zwei('Übersteiger', 'U\u0308bersteiger'), zwei('A', 'B')], [1, 1, 2]);
  // Ein Zeichen, das in einer Excel-Datei nicht stehen darf, machte die ganze Datei unlesbar.
  const z = zellen([wk('Po\u0001kal', '2026-05-01', [ue('1103a', 'A\u000b B\nC', 5)])]); t('Steuerzeichen fallen weg, ein Umbruch bleibt', [z.E1, z.A4], ['Pokal', '1103a. A B\nC']);
}
t('Nummer mit zwei Buchstaben (2er)', [splitName('2070aa. Kehrlenkersitz'), splitName('1104o. Dreh'), splitName('7. Stand'), splitName('Stand')].map(x => x.code), ['2070aa', '1104o', null, null]);
{
  // Die Tabelle rechnet je Bogen und bekommt das Ergebnis der App.
  const c = wk('X', '2026-05-01', [B, C, B], { table1: [{ taktischePunkte: 9.8 }, {}, { schwPct: 100 }], table2: [{ bar: 1 }, {}, {}] });
  const z = tabellenZeilen([c]); t('Tabelle: dreimal eine Übung, Endergebnis der App', [z.filter(r => /^1\d\d\d/.test(r[0])).length, z.at(-1)[4]], [3, app([c])[0]]);
}
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
