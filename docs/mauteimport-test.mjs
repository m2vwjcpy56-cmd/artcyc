// node docs/mauteimport-test.mjs — was der Import aus einem ausgefüllten Statistik-Blatt liest.
import * as XLSX from 'xlsx';
import { IMPORT_FEHLER, ImportError, competitionsFromCells, loadCompetitions, readLocalCells, splitDate } from '../src/lib/mauteImport.js';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

// Eine Position hat zwei Zeilen: oben die Übung, darunter die Ersatzübung. C ist i.P. des ersten
// Wettkampfs, L des zweiten. Fehlt die Zahl, gilt die Formel der Vorlage.
const blatt = (positionen, mehr = {}) => {
  const c = { E1: 'Pokal 01.03.2026', D2: '2', ...mehr };
  positionen.forEach(([haupt, ersatz], i) => [haupt, ersatz].forEach((z, j) => {
    if (!z) return;
    const r = 4 + 2 * i + j;
    c['A' + r] = z.name; c['B' + r] = '5'; c['E' + r] = '1';
    if (z.ip != null) c['C' + r] = String(z.ip);
    if (z.ip2 != null) c['L' + r] = String(z.ip2);
  }));
  return c;
};
const u = (nr, ip, ip2) => ({ name: `${1000 + nr}a. Übung ${nr}`, ip, ip2 });
const dreissig = Array.from({ length: 30 }, (_, i) => [u(i + 1, 1), null]);

{
  const p = [...dreissig];
  p[4] = [u(5, 0), u(105, 1)]; p[8] = [u(9, 0), u(109, 1)]; p[11] = [u(12, 0), u(112, 0)];
  const [w] = competitionsFromCells(blatt(p));
  t('30 Positionen, zweimal zählt die Ersatzübung, eine ohne 1: 29 in der richtigen Reihenfolge', w.exercises.map(e => Number(e.code.slice(0, 4)) - 1000),
    [1, 2, 3, 4, 105, 6, 7, 8, 109, 10, 11, ...Array.from({ length: 18 }, (_, i) => 13 + i)]);
  t('… und genau diese Position wird genannt', w.luecken, [12]);
}
t('alles gefahren: kein Hinweis', competitionsFromCells(blatt(dreissig))[0].luecken, []);
t('hinten nicht gefahren: kein Hinweis', competitionsFromCells(blatt(dreissig.map((x, i) => (i > 24 ? [u(i + 1, 0)] : x))))[0].luecken, []);
t('leere Position dazwischen: kein Hinweis', competitionsFromCells(blatt(dreissig.map((x, i) => (i === 6 ? [null, null] : x))))[0].luecken, []);
t('je Wettkampf für sich', competitionsFromCells(blatt(dreissig.map((x, i) => [u(i + 1, 1, i === 2 ? 0 : 1)]), { N1: 'Cup 01.04.2026' })).map(w => w.luecken), [[], [3]]);

// Ein Block ohne Namen, aber mit Abzügen, fiel ohne Hinweis weg.
const ohneNamen = blatt(dreissig.map((x, i) => [u(i + 1, 1, 1)]));
t('zweiter Block ohne Namen, ohne Abzug: unbenutzt', competitionsFromCells(ohneNamen).map(w => w.name), ['Pokal']);
t('… mit Abzug: heißt „Wettkampf 2“', competitionsFromCells({ ...ohneNamen, N4: '1' }).map(w => w.name), ['Pokal', 'Wettkampf 2']);

// Unsere eigene Tabelle: Bei einem Umbruch oder einem Leerzeichen am Ende schreibt sie <v xml:space="preserve">.
// Bis 25.12.2026 las der Import diese Zelle nicht, und die Übung fehlte ohne Hinweis.
{
  const mappe = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(mappe, XLSX.utils.aoa_to_sheet([['Name', null, null, null, 'X (KG1)'], [], ['', 'Pkt.', 'i.P.'], ['1103a. Reit\nsitz', 5.7, 1], [], ['1124c. Stand ', 8.8, 1]]), 'W');
  t('Übungsname mit Umbruch und Leerzeichen aus der Tabelle', competitionsFromCells(readLocalCells(XLSX.write(mappe, { type: 'buffer', bookType: 'xlsx' })))[0].exercises.map(e => [e.code, e.name, e.points]), [['1103a', 'Reit\nsitz', 5.7], ['1124c', 'Stand', 8.8]]);
}

// Was nicht geht, sagt der Import in der Sprache der App (K4): Jeder Fehler trägt einen Code mit Text.
t('zu jedem Fehler ein Text', Object.keys(IMPORT_FEHLER).sort(), Object.keys(ImportError).sort());
const datei = { arrayBuffer: async () => new TextEncoder().encode('keine Tabelle').buffer };
const fehler = async (cells, isOnline = true) => {
  globalThis.fetch = async () => ({ ok: !!cells, json: async () => ({ cells }) });
  try { await loadCompetitions(datei, { supabaseUrl: 'http://x', anonKey: 'x', isOnline }); return null; } catch (e) { return IMPORT_FEHLER[e.code] || e.message; }
};
t('Datumszelle mit Uhrzeit: derselbe Tag, auch abends', [46082, 46082.25, 46082.75].map(z => splitDate('Pokal', String(z)).iso), ['2026-03-01', '2026-03-01', '2026-03-01']);
t('altes Format ohne Netz', await fehler(null, false), 'import.errOnline');
t('nicht zu lesen', await fehler(null), 'import.errUnreadable');
t('anderes Blatt', await fehler({ A1: 'Einkauf' }), 'import.errNoSheet');
t('Vorlage ohne Wettkampf', await fehler({ C2: 'Pkt.', C3: 'i.P.' }), 'import.errNoComps');
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
