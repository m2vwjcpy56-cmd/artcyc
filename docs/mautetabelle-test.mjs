// node docs/mautetabelle-test.mjs — Export „Tabelle“ und wieder einlesen: derselbe Wettkampf, dieselben Punkte.
import * as xlsx from 'xlsx';
import { csvText, layoutMaute, tabellenZeilen } from '../src/lib/mauteExport.js';
import { competitionsFromCells, hasMarks, programSnapshot, readLocalCells, wertungAus } from '../src/lib/mauteImport.js';
import { compFinalScore } from '../src/lib/wertung.js';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

const exercises = [[1103, 5.0], [1186, 6.4], [1124, 8.8], [1271, 11.0], [1006, 4.0], [1104, 10.0]].map(([nr, points], i) => ({ nr: nr + 'a', name: 'Übung ' + (i + 1), points }));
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
  t('… dieselben Übungen, keine Summenzeile darunter', w[0].exercises.map(e => [e.code, e.name, e.points]), exercises.map(e => [e.nr, e.name, e.points]));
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
  const wechsel = { ...c, name: 'Pokal', date: '2026-05-01', exercises: exercises.map((e, i) => (i === 1 ? { nr: '1200a', name: 'Neu', points: 7 } : e)) };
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
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
