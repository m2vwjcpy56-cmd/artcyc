// node docs/mautetabelle-test.mjs — Export „Tabelle“ und wieder einlesen: derselbe Wettkampf, dieselben Punkte.
import * as xlsx from 'xlsx';
import { csvText, layoutMaute, tabellenZeilen } from '../src/lib/mauteExport.js';
import { competitionsFromCells, hasMarks, programSnapshot, readLocalCells, wertungAus } from '../src/lib/mauteImport.js';
import { compFinalScore } from '../src/lib/wertung.js';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

const exercises = [[1103, 5.0], [1186, 6.4], [1124, 8.8], [1271, 11.0], [1006, 4.0], [1104, 10.0]].map(([nr, points], i) => ({ code: nr + 'a', name: 'Übung ' + (i + 1), points }));
const leer = () => exercises.map(() => ({}));
const mit = (platz) => { const z = leer(); for (const [i, e] of Object.entries(platz)) z[i] = e; return z; };
const datei = (comps) => { const wb = xlsx.utils.book_new(); xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(tabellenZeilen(comps)), 'Wettkampfstatistik'); return competitionsFromCells(readLocalCells(xlsx.write(wb, { type: 'array', bookType: 'xlsx' }))); };
const punkte = (w) => compFinalScore({ exercises: programSnapshot(w) }, wertungAus(w));
const zeichen = (tab) => (tab || []).map(e => [e?.cross || 0, e?.wave || 0, e?.bar || 0, e?.circle || 0, e?.schwPct || 0, e?.taktischePunkte || 0]);

// zwei Kampfgerichte: 1 Kreuz, 1 Strich, einmal 50 %, ein taktischer Zuschlag
const c = { name: 'Kreisfinale', date: '2026-03-01', kampfgerichte: 2, exercises,
  table1: mit({ 0: { cross: 1 }, 2: { schwPct: 50 }, 3: { taktischePunkte: 12.2 } }), table2: mit({ 1: { bar: 1 }, 3: { taktischePunkte: 12.2 } }) };
{
  const w = datei([c]), soll = compFinalScore({ exercises }, c);
  t('zwei Kampfgerichte: ein Wettkampf', w.map(x => [x.name, x.dateISO, x.kampfgerichte, x.luecken]), [['Kreisfinale', '2026-03-01', 2, []]]);
  t('… dasselbe Endergebnis', punkte(w[0]), soll);
  t('… dieselben Zeichen', [zeichen(wertungAus(w[0]).table1), zeichen(wertungAus(w[0]).table2)], [zeichen(c.table1), zeichen(c.table2)]);
  t('… dieselben Übungen, keine Summenzeile darunter', w[0].exercises.map(e => [e.code, e.name, e.points]), exercises.map(e => [e.code, e.name, e.points]));
}
{
  // „Gesamt“: ein Bogen für alle drei Kampfgerichte
  const g = { ...c, kampfgerichte: 3, abzug_gesamt: true, table1: mit({ 0: { cross: 3 }, 2: { schwPct: 60, schwHits: [50, 10] }, 3: { taktischePunkte: 12.2 } }), table2: [] };
  const z = tabellenZeilen([g]); t('(alle KG): steht über x, darunter das Datum, daneben die Anzahl', [z[0][4], z[1][4], z[1][3], z[2].slice(2, 11)], ['Kreisfinale (alle KG)', '2026-03-01', 3, ['i.P.', 'T', 'x', '~', '|', '○', '10%', '50%', '100%']]);
  const w = datei([g]); t('(alle KG): ein Wettkampf, dasselbe Endergebnis', w.map(x => [x.name, x.kampfgerichte, punkte(x)]), [['Kreisfinale', 3, compFinalScore({ exercises }, g)]]);
  t('… beide Stufen', wertungAus(w[0]).table1[2].schwHits, [10, 50]);
}
{
  const ein = { ...c, kampfgerichte: 1, table2: [] }, vier = { ...c, date: '2026-04-01', kampfgerichte: 4, table3: mit({ 5: { circle: 1 } }), table4: mit({ 5: { wave: 2 } }) };
  const wechsel = { ...c, name: 'Pokal', date: '2026-05-01', exercises: exercises.map((e, i) => (i === 1 ? { code: '1200a', name: 'Neu', points: 7 } : e)) };
  const w = datei([wechsel, vier, ein, c]);
  t('ein, zwei und vier Kampfgerichte, Programmwechsel', w.map(x => [x.name, x.dateISO, x.kampfgerichte, punkte(x), hasMarks(x)]), [ein, c, vier, wechsel].map(x => [x.name, x.date, x.kampfgerichte, compFinalScore({ exercises: x.exercises }, x), true]));
  t('die neue Übung steht an ihrem Platz', w[3].exercises.map(e => e.code), ['1103a', '1200a', '1124a', '1271a', '1006a', '1104a']);
  t('mehr als 15 Blöcke', datei(Array.from({ length: 9 }, (_, i) => ({ ...c, date: `2026-06-0${i + 1}` }))).map(x => x.kampfgerichte), Array(9).fill(2));
}
{
  // CSV: wird hier gelesen, der Server machte aus 5,7 Punkten 57.
  const mitKomma = { ...c, name: 'Pokal; "Süd"', exercises: exercises.map((e, i) => (i === 0 ? { ...e, name: 'Größe; frei', points: 5.7 } : e)) };
  const text = csvText(tabellenZeilen([mitKomma, { ...mitKomma, date: '2026-04-01', kampfgerichte: 4 }]));
  const lies = (bytes) => { const z = readLocalCells(bytes); return z && competitionsFromCells(z).map(x => [x.name, x.dateISO, x.kampfgerichte, punkte(x), x.exercises[0].name, x.exercises[0].points]); };
  const soll = [mitKomma, { ...mitKomma, date: '2026-04-01', kampfgerichte: 4 }].map(x => [x.name, x.date, x.kampfgerichte, compFinalScore({ exercises: x.exercises }, x), 'Größe; frei', 5.7]);
  t('CSV: dieselben Wettkämpfe, dieselben Punkte', lies(new TextEncoder().encode(text)), soll);
  // So sichert Excel sie wieder: Zeilenende mit \r\n, deutsches Datum, Umlaute in Windows-1252
  const excel = text.slice(1).replace(/\n/g, '\r\n').replace(/2026-0(\d)-01/g, '01.0$1.2026').replace(/○/g, 'o');
  t('… auch aus Excel neu gesichert', lies(Uint8Array.from(excel, z => z.charCodeAt(0))), soll);
  t('eine andere CSV oder altes Excel geht weiter zum Server', [lies(new TextEncoder().encode('Datum;Übung\n1;2')), lies(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0]))], [null, null]);
}
{
  // Zwei am selben Tag: der früher eingetragene steht links, egal wie die Auswahl sortiert war (E5).
  const am = (name, created, date = '2026-05-01') => ({ ...c, name, date, created });
  const vor = am('Vormittag', '2026-05-01T09:00:00+00:00'), nach = am('Nachmittag', '2026-05-01T15:00:00+00:00');
  const folge = (l) => layoutMaute(l).selected.map(x => x.name);
  t('zwei am selben Tag, neueste zuerst gewählt', folge([nach, vor]), ['Vormittag', 'Nachmittag']);
  t('… und umgekehrt gewählt', folge([vor, nach]), ['Vormittag', 'Nachmittag']);
  t('ohne Datum ans Ende', folge([am('Ohne', null, null), nach, am('Früher', null, '2026-04-01')]), ['Früher', 'Nachmittag', 'Ohne']);
}
{
  // Reste und Lücken: allein stehende (KG2), gleicher Name am anderen Tag
  const zellen = { C3: 'i.P.', A4: '1103a. Übung 1', B4: '5', C4: '1', L4: '1', E1: 'Cup (KG1)', E2: '2026-01-01', E4: '1', N1: 'Cup (KG2)', N2: '2026-01-02', N4: '1' };
  t('anderer Tag bleibt ein eigener Wettkampf', competitionsFromCells(zellen).map(x => [x.name, x.dateISO, x.kampfgerichte]), [['Cup', '2026-01-01', 1], ['Cup', '2026-01-02', 1]]);
}
// ── Fälle vom 25.12.2026, mit derselben Eingabe am iPhone (MauteSelfCheck.swift) ──
const csv = (comps) => competitionsFromCells(readLocalCells(new TextEncoder().encode(csvText(tabellenZeilen(comps)))));
const A = { code: '1103a', name: 'A', points: 5.7 }, B = { code: '1124c', name: 'B', points: 8.8 };
const wk = (exercises, mehr) => ({ name: 'Pokal', date: '2026-05-01', kampfgerichte: 2, exercises, table1: [{}], table2: [{}], ...mehr });
/** Die sechs Zeilen unter den Übungen: [Beschriftung, Werte über x] */
const summen = (comps, mehr) => tabellenZeilen(comps, mehr).slice(-6).map(z => [z[0], ...z.filter((_, i) => i % 9 === 4)]);
{
  // Fall 1: nr ist der Listenplatz
  const w = [wk([{ nr: 1, ...A }, { nr: 2, ...B }])];
  t('Fall 1, CSV: Übungsnummer statt Listenplatz', tabellenZeilen(w).map(z => z[0]).filter(x => /^\d/.test(x)), ['1103a. A', '1124c. B']);
  t('… und nach dem Einlesen sind sie da', [csv(w), datei(w)].map(l => l[0].exercises.map(e => e.code)), [['1103a', '1124c'], ['1103a', '1124c']]);
}
{
  // Fall 5: Was im Kopf steht, kommt aus Tabelle und CSV wieder zurück, je Kampfgericht
  const je = (name, kind) => wk([A], { name, kind, table1: [{ cross: 1 }], table2: [{ bar: 1 }] });
  const l = ['', '   ', 'Ort:', 'Pokal · 01.05.2026', 'Wettkampf 2'].map(x => je(x)).concat(je('', 'training'), je('Ort: ', 'training'));
  const soll = ['Wettkampf', 'Wettkampf', 'Wettkampf', 'Pokal', 'Wettkampf 2', 'Training', 'Training'].map(x => [x, 2, 5.1]);
  t('Fall 5: Namen in der Tabelle', l.map(x => tabellenZeilen([x])[0].filter((_, i) => i % 9 === 4)), soll.map(([x]) => [x + ' (KG1)', x + ' (KG2)']));
  t('… kein Wettkampf geht beim Einlesen verloren', [csv, datei].map(f => l.map(x => f([x]).map(w => [w.name, w.kampfgerichte, punkte(w)])[0])), [soll, soll]);
}
{
  // Fall 9: Ohne Übungen gibt es nichts zu rechnen. Bis 25.12.2026 stand −0,1 da, auch bei eingetragenem Ergebnis
  const ohne = (mehr) => wk([], { table1: [{ cross: 1 }], ...mehr });
  t('Fall 9: ohne Übungen kein −0,1', [summen([ohne()]), summen([ohne({ pdf_ref: { endergebnis: 50 } })])].map(s => s.map(z => z[1])), [[null, null, null, null, null, null], [null, null, null, null, null, 50]]);
}
{
  // Fall 10: Rundung wie im Endergebnis, Zuschlag mit drei Stellen, Beschriftung in der Sprache der App
  const halb = wk([{ code: '1103a', name: 'A', points: 2.3 }], { abzug_gesamt: true, table1: [{ schwPct: 50 }], table2: [] });
  t('Fall 10: ein halbes Hundertstel wird aufgerundet', summen([halb]), [['Anerkannt', 2.3], ['Abzug Schwierigkeit', 0.58], ['Abzug Ausführung', 0], ['Gesamtabzug', 0.58], ['Ergebnis', 1.73], ['Endergebnis', 1.73]]);
  const fein = wk([A, B], { table1: [{ taktischePunkte: 5.867 }, { cross: 1 }], table2: [{ taktischePunkte: 5.867 }, {}] });
  t('… der Zuschlag behält drei Stellen und kommt genauso zurück', [tabellenZeilen([fein])[3][3], csv([fein]).map(punkte), datei([fein]).map(punkte)], [0.167, [14.57], [14.57]]);
  const einer = wk([A, B], { table1: [{}, { taktischePunkte: 9.8 }], table2: [{ bar: 1 }, {}] }), app = compFinalScore({ exercises: [A, B] }, einer);
  t('… nur ein Kampfgericht wertet auf: mit dem Ergebnis der App zurück', [app, summen([einer]).at(-1), csv([einer]).map(punkte)], [14.5, ['Endergebnis', 14.5, null], [14.5]]);
  const worte = ['Recognized', 'Difficulty deduction', 'Execution deduction', 'Total deduction', 'Result', 'Final score'];
  t('… andere Sprache, gleicher Inhalt', [summen([einer], { worte }).map(z => z[0]), competitionsFromCells(readLocalCells(new TextEncoder().encode(csvText(tabellenZeilen([einer], { worte, punkte: 'pts' }))))).map(punkte)], [worte, [14.5]]);
}
{
  // Fall 11 je Bogen: unter dem Programmwert steht kein Zuschlag, das Endergebnis bleibt das der App
  const w = wk([A], { table1: [{ taktischePunkte: 5, cross: 1 }], table2: [{ taktischePunkte: 5 }] }), z = tabellenZeilen([w]);
  t('Fall 11: kein negativer Zuschlag', [z[3][3], z[3][12], summen([w]).at(-1)[1]], [null, null, 4.9]);
}
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
