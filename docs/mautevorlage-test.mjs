// node docs/mautevorlage-test.mjs — die ausgefüllte Vorlage: jeder Wettkampf mit seinen Punkten, und was die Vorlage nicht kann, wird genannt.
// Dieselben Fälle prüft das iPhone in MauteSelfCheck.swift (Fall 11 bis 14).
import { readFileSync } from 'node:fs';
import { abweichungen, fillMauteTemplateBytes, layoutMaute, tabellenZeilen } from '../src/lib/mauteExport.js';
import { competitionsFromCells, programSnapshot, readLocalCells, splitName, wertungAus } from '../src/lib/mauteImport.js';
import { compFinalScore } from '../src/lib/wertung.js';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

const vorlage = readFileSync(new URL('../public/wettkampfstatistik-vorlage.xlsm', import.meta.url));
const ue = (nr, name, points) => ({ nr, name, points });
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
t('Nummer mit zwei Buchstaben (2er)', [splitName('2070aa. Kehrlenkersitz'), splitName('1104o. Dreh'), splitName('7. Stand'), splitName('Stand')].map(x => x.code), ['2070aa', '1104o', null, null]);
{
  // Die Tabelle rechnet je Bogen und bekommt das Ergebnis der App.
  const c = wk('X', '2026-05-01', [B, C, B], { table1: [{ taktischePunkte: 9.8 }, {}, { schwPct: 100 }], table2: [{ bar: 1 }, {}, {}] });
  const z = tabellenZeilen([c]); t('Tabelle: dreimal eine Übung, Endergebnis der App', [z.filter(r => /^1\d\d\d/.test(r[0])).length, z.at(-1)[4]], [3, app([c])[0]]);
}
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
