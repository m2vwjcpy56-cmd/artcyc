// =============================================================
// ArtCyc Coach — Voller Export in die offizielle Maute-Wettkampfstatistik
// =============================================================
// Befüllt die ORIGINAL-Vorlage (.xlsm) „chirurgisch": Es werden nur die
// Werte-Zellen im Blatt „Programm" (sheet1.xml) ersetzt — Diagramme, VBA-
// Makros, Formeln und alle anderen Blätter bleiben unangetastet. Excel
// rechnet beim Öffnen alles neu (fullCalcOnLoad).
//
// Layout „Programm" (aus der Vorlage abgeleitet):
//  • 15 Wettkampf-Blöcke à 9 Spalten, Block k beginnt bei Spalte 3+9*(k-1).
//    Spalten je Block: i.P.(+0, FORMEL → nicht anfassen), T(+1), X(+2),
//    ~(+3), |(+4), ○(+5), 10%(+6), 50%(+7), 100%(+8).
//  • Block-Kopf: Name in Zeile 1 (Spalte +2), „Anz." (Kampfgerichte) in
//    Zeile 2 (Spalte +1).
//  • 30 Übungs-Slots in geraden Zeilen 4,6,…,62. Spalte A = Name, B = Punkte
//    (treibt die i.P.-Formel).
//  • Abwertungen = GESAMTSUMME aller Kampfgerichte (KG1 + KG2) — laut Maute-
//    Anleitung. %-Spalten zählen, in wie vielen KGs die Stufe vergeben wurde.
// =============================================================

import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { aelter } from './datum.js';
import { programForCompetition, uebungsnummer } from './bogenkopie.js';
import { calcTableResult, compFinalScore, kgZahl, ohneBogen, schwStufen, zaehlendeBoegen, zeileZu } from './wertung.js';
import { runde, zahlText } from './zahl.js';

const VORLAGE_URL = ((typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.BASE_URL) || '/') + 'wettkampfstatistik-vorlage.xlsm';
const MAX_EXERCISES = 30;
export const MAX_COMPS = 15;

function colLetter(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
// Steuerzeichen außer Tabulator und Umbruch sind in XML verboten: Mit einem davon ginge die ganze Datei nicht auf.
function xmlEsc(s) {
  // eslint-disable-next-line no-control-regex
  return String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function dateShort(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[3] + '.' + m[2] + '.' + m[1].slice(2) : (iso || '');
}

// Der Name zum Vergleichen: ohne Groß/klein, ohne Punkte am Rand, und ein „Ü“ aus zwei Zeichen ist dasselbe wie
// eins aus einem (am iPhone vergleicht Swift von allein so).
function normName(s) {
  return String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '');
}
const punkteVon = (ex) => Math.round(Number(ex.points || 0) * 1000) / 1000;

// Woran eine Zeile im Blatt hängt, je Übung der gewählten Wettkämpfe: Übung, Punkte und die
// wievielte gleiche im Programm. Bis 25.12.2026 zählte nur die Übung. Änderten sich ihre Punkte
// von einem Jahr zum nächsten, rechnete das Blatt alle Wettkämpfe mit denen des ersten, und von
// zwei gleichen im selben Programm fehlte eine. Gegenstück: `zeilenSchluessel` in MauteExport.swift.
//
// Mal mit, mal ohne Nummer erfasst ist dieselbe Übung, aber nur, wenn der Name zu genau einer
// Nummer gehört. Stehen beide im selben Programm, sind es zwei.
function zeilenSchluessel(listen) {
  const nummern = new Map();
  listen.flat().forEach((ex) => {
    const c = uebungsnummer(ex).toLowerCase(), n = normName(ex.name);
    if (c && n) nummern.set(n, (nummern.get(n) || new Set()).add(c));
  });
  return listen.map((exs) => {
    const hier = new Set(exs.map(ex => uebungsnummer(ex).toLowerCase())), gleiche = new Map();
    return exs.map((ex, i) => {
      const n = normName(ex.name), punkte = punkteVon(ex), treffer = [...(nummern.get(n) || [])];
      let nr = uebungsnummer(ex), uebung = nr.toLowerCase();
      if (!nr && treffer.length === 1 && !hier.has(treffer[0])) nr = uebung = treffer[0];
      // Ohne Nummer und Namen bleibt nur der Platz. Ohne Punkte ist es eine leere Zeile.
      if (!nr) uebung = n || (punkte ? '#' + i : '');
      if (!uebung) return null;
      const mal = (gleiche.get(uebung + '|' + punkte) || 0) + 1;
      gleiche.set(uebung + '|' + punkte, mal);
      return { key: uebung + '|' + punkte + '|' + mal, uebung, nr, name: ex.name || '', points: punkte };
    });
  });
}

// Baut die Map ref → { kind:'n'|'s', val } der zu setzenden Zellen.
//
// NEU (Maute-konform): Die Übungs-Zeilen sind die VEREINIGUNG aller in den
// gewählten Wettkämpfen tatsächlich geturnten Übungen (siehe `zeilenSchluessel`,
// Reihenfolge egal). Pro Wettkampf wird die Spalte „i.P." (im Programm) gezielt
// auf 1/0 gesetzt — 1, wenn die Übung im Programm DIESES Wettkampfs war, sonst 0.
// So bildet der Export Programmwechsel über die Saison korrekt ab (statt alles an
// EIN gewähltes Programm zu binden). Jeder Wettkampf `c` trägt sein eigenes
// `c.exercises` (Programm-Übungen, index-treu zu table1..4).
// Zeilen-Belegung: 30 Positionen, bis auf die letzte × 2 Zeilen (Parität zur nativen App, MauteExport.layout).
//
// Die Vorlage hat pro Position ZWEI Zeilen: die Hauptzeile (4, 6, … 62) für die
// Übung, mit der die Saison begann, und darunter (5, 7, … 61) eine Zweitzeile für
// die Übung, die sie später ersetzt hat. Welche der beiden pro Wettkampf gilt, sagt
// die 1 in „i.P." — so bildet Maute Programmwechsel ab. Beide Zeilen sind
// vollwertig (eigene Formeln, Summen, Schwierigkeitsblock).
// ⚠️ Position 30 hat KEINE Zweitzeile: In Zeile 63 stehen die Summen. Eine Übung dort überschriebe
// sie, und ihre Punkte und Abzüge fehlten im Ergebnis.
//
// Regeln, die erste die greift gilt:
//  a) an der eigenen Programmposition wurde eine Übung ersetzt → deren Zweitzeile
//  b) die eigene Position ist noch leer (erstes Programm) → Hauptzeile
//  c) irgendeine Position, deren Übung in diesem Wettkampf fehlt → deren Zweitzeile
//  d) irgendeine freie Zeile — Hauptsache, die Übung hat eine (gemeldet)
//  e) alle 59 Zeilen belegt → fällt heraus (gemeldet)
const primaryRow = (i) => 4 + 2 * i;
const secondaryRow = (i) => 5 + 2 * i;
const hatZweitzeile = (i) => i < MAX_EXERCISES - 1;

// Chronologisch, ältester zuerst — so liest Maute das Blatt, ohne Datum ans Ende. Erst kappen,
// dann sortieren, sonst fielen bei >15 gewählten die neuesten heraus.
function orderedSelection(comps, max) {
  const mitTag = (c) => ({ date: c.date || '9999', created: c.created });
  return (comps || []).slice(0, max).sort((a, b) => aelter(mitTag(a), mitTag(b)));
}
const compLabel = (c) => (anzeigeName(c) || c.date || '?');

/** Der Name ohne das angehängte Datum („Kür · 01.05.26“). Eine Feldbeschriftung („Ort:“) ist keiner. Leer, wenn
 *  nichts bleibt. Am iPhone `anzeigename`. */
export function anzeigeName(c) {
  const name = String(c?.name || '').trim().replace(/(^|\s+)·\s+\d{1,2}\.\d{1,2}\.(\d{2}|\d{4})$/, '');
  return name.endsWith(':') ? '' : name;
}
/** Im Blatt steht immer ein Name, sonst übergeht der Import den Wettkampf. Nicht übersetzt: An „Training“ erkennt er,
 *  dass es keiner ist. */
const blattName = (c) => anzeigeName(c) || (c.kind === 'training' ? 'Training' : 'Wettkampf');

/** Die Wettkämpfe für den Export: jeder mit seinen Übungen, und mit Nummer heißen sie wie im Reglement.
 *  `reglementName(übung)` liefert den Namen in der Sprache der App. */
export const fuerExport = (comps, programMap, reglementName) => comps.map(c => ({ ...c,
  exercises: (programForCompetition(c, programMap)?.exercises || []).map(e => {
    const code = uebungsnummer(e);
    return code ? { ...e, name: reglementName({ ...e, code }) || e.name } : e;
  }) }));

export function layoutMaute(comps, max = MAX_COMPS) {
  const selected = orderedSelection(comps, max);
  const slots = Array.from({ length: MAX_EXERCISES }, () => ({ primary: null, secondary: null }));
  const placed = new Map();
  const compsOf = new Map();
  const replaced = [], displaced = [], droppedUs = [];
  const jeWettkampf = zeilenSchluessel(selected.map(c => c.exercises || []));
  // Hat dieselbe Übung mehrere Punktwerte, gehören sie in den Hinweisen dazu, sonst stünde da „A → A“.
  const werte = new Map();
  jeWettkampf.flat().forEach(u => u && werte.set(u.uebung, (werte.get(u.uebung) || new Set()).add(u.points)));
  const anzeige = (u) => (werte.get(u.uebung).size > 1 ? `${u.name} (${zahlText(u.points, Number.isInteger(runde(u.points * 10)) ? 1 : 2)})`.trim() : u.name);
  selected.forEach((c, w) => {
    const keys = new Set(jeWettkampf[w].map(u => u?.key));
    const cname = compLabel(c);
    jeWettkampf[w].forEach((u, pos) => {
      if (!u) return;
      const k = u.key;
      if (!compsOf.has(k)) compsOf.set(k, []);
      compsOf.get(k).push(cname);
      if (placed.has(k)) return;
      const gone = (j) => !!slots[j].primary && !keys.has(slots[j].primary.key);
      const n = MAX_EXERCISES;
      if (pos < n && hatZweitzeile(pos) && !slots[pos].secondary && gone(pos)) {   // a
        slots[pos].secondary = u; placed.set(k, pos);
        replaced.push({ pos: pos + 1, from: anzeige(slots[pos].primary), to: anzeige(u), since: cname }); return;
      }
      if (pos < n && !slots[pos].primary) { slots[pos].primary = u; placed.set(k, pos); return; }   // b
      let j = slots.findIndex((s, i) => hatZweitzeile(i) && !s.secondary && gone(i));   // c
      if (j >= 0) { slots[j].secondary = u; placed.set(k, j); replaced.push({ pos: j + 1, from: anzeige(slots[j].primary), to: anzeige(u), since: cname }); return; }
      j = slots.findIndex(s => !s.primary);                                                // d
      if (j >= 0) { slots[j].primary = u; placed.set(k, j); displaced.push({ name: anzeige(u), pos: j + 1, wanted: pos + 1 }); return; }
      j = slots.findIndex((s, i) => hatZweitzeile(i) && !s.secondary);   // d
      if (j >= 0) { slots[j].secondary = u; placed.set(k, j); displaced.push({ name: anzeige(u), pos: j + 1, wanted: pos + 1 }); return; }
      placed.set(k, -1); droppedUs.push(u);            // e
    });
  });
  const rows = [];
  slots.forEach((s, i) => {
    if (s.primary) rows.push({ row: primaryRow(i), ex: s.primary });
    if (s.secondary) rows.push({ row: secondaryRow(i), ex: s.secondary });
  });
  const dropped = droppedUs.map(u => ({ name: anzeige(u), comps: compsOf.get(u.key) || [] }));
  return { selected, uebungen: new Map(selected.map((c, w) => [c, jeWettkampf[w]])), rows, replaced, displaced, dropped, total: placed.size };
}

// Zeilen und Spalten A, B: welche Übungen im Blatt stehen.
function stammZellen(map, L) {
  // Stammdaten je Zeile: Name (A) + Punkte (B) — Haupt- UND Zweitzeilen. Die Punkte
  //    der Zweitzeile zählen in der Vorlage über i.P. in „Aufgestellt" und im
  //    Schwierigkeitsblock; sie müssen da sein.
  L.rows.forEach(({ row: r, ex: u }) => {
    const pos = (r - 4 >> 1) + 1;
    const nr = u.nr ? u.nr + '. ' : pos + '. ';
    map.set('A' + r, { kind: 's', val: nr + (u.name || ('Übung ' + pos)) });
    map.set('B' + r, { kind: 'n', val: u.points });
  });
}

// Ein Block: i.P. (1/0) je Übung und die Abzüge der übergebenen Bögen. Die Vorlage bekommt alle
// Bögen eines Wettkampfs in einen Block, die Tabelle je Bogen einen eigenen (`zusatz` = „ (KG1)“).
function blockZellen(map, L, k, c, boegen, n, zusatz = '') {
  const base = 3 + 9 * k;                 // 1-basierte Spalte von i.P.
  const iPcol = colLetter(base);          // Spalte „i.P." (C, L, …) — wird jetzt gesetzt
  const nameCol = colLetter(base + 2);    // E, N, …
  const anzCol = colLetter(base + 1);     // D, M, …
  // Name in Zeile 1, Datum als Excel-Seriennummer in die Datumszelle darunter (Zeile 2,
  // Datumsformat der Vorlage) — so führen es die echten Maute-Dateien. Parität zu iOS.
  map.set(nameCol + '1', { kind: 's', val: blattName(c) + zusatz });
  const serial = excelSerial(c.date);
  if (serial != null) map.set(nameCol + '2', { kind: 'n', val: serial });
  map.set(anzCol + '2', { kind: 'n', val: n });

  const D = colLetter(base + 1), E = colLetter(base + 2), F = colLetter(base + 3),
    G = colLetter(base + 4), H = colLetter(base + 5), I = colLetter(base + 6),
    J = colLetter(base + 7), K = colLetter(base + 8);

  // Übungen DIESES Wettkampfs: Schlüssel → { ex, j } (j = Index in table1..4).
  const own = c.exercises || [], schluessel = L.uebungen.get(c);
  const idxByKey = new Map(own.map((ex, j) => [schluessel[j]?.key, { ex, j }]));

  // Zeichen ohne eigene Zeile: Randabzüge (alle, nicht nur der erste), Zeichen hinter der letzten
  // Übung und auf einer leeren Programmzeile. Die App zählt sie, also stehen sie bei der letzten Übung
  // DIESES Wettkampfs, die eine Zeile hat, die vor der ersten Übung bei der ersten. Sie tragen keine
  // Schwierigkeit, die %-Spalten bleiben unberührt. Hatte eine Übung im Blatt keinen Platz mehr,
  // fehlen ihre Zeichen mit ihr.
  const imBlatt = new Set(L.rows.map(x => x.ex.key)), mitZeile = schluessel.filter(u => imBlatt.has(u?.key));
  const extra = new Map();                       // Übungs-Schlüssel → { cross, wave, bar, circle }
  boegen.forEach(b => b.zeilen.forEach((e, i) => {
    if (!e || e.included === false || (!e.edge && schluessel[i])) return;
    const kk = (e.edge === 'pre' ? mitZeile[0] : mitZeile.at(-1))?.key;
    const acc = extra.get(kk) || { cross: 0, wave: 0, bar: 0, circle: 0 };
    for (const f of Object.keys(acc)) acc[f] += Number(e[f] || 0);
    extra.set(kk, acc);
  }));

  // Jede belegte Zeile bekommt pro Wettkampf ihre 1 oder 0 — auch die Zweitzeile.
  L.rows.forEach(({ row: r, ex: u }) => {
    const hit = idxByKey.get(u.key);
    if (!hit) { map.set(iPcol + r, { kind: 'n', val: 0 }); return; } // nicht im Programm → i.P.=0
    map.set(iPcol + r, { kind: 'n', val: 1 });                       // im Programm → i.P.=1
    const ex = hit.ex, idx = hit.j;
    // Eine Bogenzeile gehört zur Übung an ihrem Platz: So rechnet die App. Kennung und Nummer der
    // Zeile zählen hier nicht.
    const entries = boegen.map(b => zeileZu(b, idx) || {});
    const sum = (kp) => entries.reduce((acc, e) => acc + Number(kp(e) || 0), 0);
    // Der größte Zuschlag gilt. Eine fehlende Zeile gibt keinen, und einen negativen kennt das Reglement
    // nicht. Er zählt auch auf einer abgewählten Zeile, wie in der App.
    const zuschlag = (e) => (Number(e?.taktischePunkte) > 0 ? Number(e.taktischePunkte) - Number(ex.points || 0) : 0);
    const stufen = entries.flatMap(schwStufen);
    const pctCount = (p) => stufen.filter(v => v === p).length;
    const setN = (col, v) => { if (v) map.set(col + r, { kind: 'n', val: runde(v, 3) }); };
    setN(D, Math.max(0, ...boegen.map(b => zuschlag(b.zeilen[idx]))));
    const add = extra.get(u.key) || { cross: 0, wave: 0, bar: 0, circle: 0 };
    setN(E, sum(e => e.cross) + add.cross); // X (inkl. Zeichen ohne eigene Zeile)
    setN(F, sum(e => e.wave) + add.wave);   // ~
    setN(G, sum(e => e.bar) + add.bar);     // |
    setN(H, sum(e => e.circle) + add.circle); // ○
    setN(I, pctCount(10));      // 10%
    setN(J, pctCount(50));      // 50%
    setN(K, pctCount(100));     // 100%
  });
}

function buildCellMap(comps, L = layoutMaute(comps)) {
  const map = new Map();
  stammZellen(map, L);
  L.selected.forEach((c, k) => blockZellen(map, L, k, c, zaehlendeBoegen(c), kgZahl(c)));
  addCachedResults(map, L.selected.length);
  return map;
}

/// Wettkämpfe, bei denen die Vorlage ein anderes Ergebnis zeigt als die App. Sie rechnet selbst und kennt
/// nur eine Aufwertung für alle Kampfgerichte, keine Pauschale und keinen Wettkampf ohne Bogen. `app` ist null,
/// wenn auch die App kein Ergebnis hat. Ein Hundertstel kommt vom Runden je Kampfgericht und zählt nicht.
/// Am iPhone `LayoutReport.abweichend`. Die Tabelle betrifft es hier nicht, sie bekommt das Ergebnis der App.
export function abweichungen(comps) {
  const L = layoutMaute(comps), map = buildCellMap(comps, L);
  return L.selected.map((c, k) => ({
    name: anzeigeName(c), kind: c.kind, date: c.date || null,
    app: compFinalScore(c.exercises?.length ? { exercises: c.exercises } : null, c),
    blatt: runde(map.get(colLetter(10 + 9 * k) + '64').val),
  })).filter(x => x.app == null || Math.abs(x.app - x.blatt) > 0.015);
}

const SUMMEN = ['Anerkannt', 'Abzug Schwierigkeit', 'Abzug Ausführung', 'Gesamtabzug', 'Ergebnis', 'Endergebnis'];
/// „Tabelle“ und „CSV“: dieselben Zellen an denselben Plätzen wie in der Vorlage, nur je Bogen
/// ein Block. So liest der Import beider Apps sie zurück, ohne dass etwas verrutscht. `worte` beschriftet
/// die Summen in der Sprache der App, der Import liest sie nicht.
export function tabellenZeilen(comps, { titel = 'ArtCyc Coach', punkte = 'Pkt.', worte = SUMMEN } = {}) {
  const map = new Map(), L = layoutMaute(comps, Infinity);
  stammZellen(map, L);
  const bloecke = L.selected.flatMap(c => zaehlendeBoegen(c).map((b, i) => ({ c, b, erster: i === 0, n: b.kg === null ? kgZahl(c) : 1 })));
  const text = (ref, val) => map.set(ref, { kind: 's', val });
  text('A1', 'Name'); text('A3', titel); text('B3', punkte);
  bloecke.forEach(({ c, b, n }, k) => {
    blockZellen(map, L, k, c, [b], n, b.kg === null && n > 1 ? ' (alle KG)' : ` (KG${b.kg || 1})`);
    if (c.date) text(colLetter(5 + 9 * k) + '2', c.date);
    text(colLetter(3 + 9 * k) + '2', 'Anz.');
    ['i.P.', 'T', 'x', '~', '|', '○', '10%', '50%', '100%'].forEach((w, i) => text(colLetter(3 + 9 * k + i) + '3', w));
  });
  // Summen unter der letzten Übung, über x: in der Spalte „i.P.“ hielte sie der Import für Übungen.
  let r = Math.max(3, ...L.rows.map(x => x.row)) + 2;
  const summe = (i, wert) => {
    text('A' + r, worte[i]);
    bloecke.forEach((x, k) => { const v = wert(x); if (v != null) map.set(colLetter(5 + 9 * k) + r, { kind: 'n', val: runde(v) }); });
    r += 1;
  };
  const prog = (c) => ({ exercises: c.exercises || [] });
  const bogen = (fn) => ({ c, b, n }) => (ohneBogen(c) || !c.exercises?.length ? null : fn(calcTableResult(prog(c), b.zeilen, b.pauschal), n));
  summe(0, bogen(e => e.anerkannt));
  summe(1, bogen((e, n) => e.abzugSchwierigkeit / n));
  summe(2, bogen((e, n) => e.abzugAusfuehrung / n));
  summe(3, bogen((e, n) => e.abzugGesamt / n));
  summe(4, bogen((e, n) => e.anerkannt - e.abzugGesamt / n));
  summe(5, ({ c, erster }) => (erster ? compFinalScore(prog(c), c) : null));
  return Array.from({ length: r - 1 }, (_, z) => Array.from({ length: 2 + 9 * bloecke.length }, (_, sp) => map.get(colLetter(sp + 1) + (z + 1))?.val ?? null));
}

/// Zeilen als CSV. Deutsches Excel erwartet bei Trennung mit Strichpunkt das KOMMA als Dezimalzeichen —
/// mit Punkt liest es „5.70" als Text oder Datum. Nur reine Zahlen umstellen, damit Namen mit Punkt
/// („1186a. Maute-Sprung") bleiben.
export const csvText = (rows) => '\ufeff' + rows.map(r => r.map(v => {
  const s = String(v ?? '').replace(/^(-?\d+)\.(\d+)$/, '$1,$2');
  return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}).join(';')).join('\n');

// Excel-Datumsseriennummer (Tage seit 1899-12-30) für ein ISO-Datum.
function excelSerial(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return null;
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000);
}

// Rechnet die Formeln der Vorlage vor und legt die Werte als Cache in die Formelzellen
// (Formeln bleiben stehen). iPhone-Vorschau und Numbers rechnen nicht nach und zeigten
// überall 0 („keine Abzüge, Punktzahl 00", Ruben 28.09.). Zeilen 4…62 = Übungen;
// Schwierigkeitsblock: F(r+72) = (B+T)·i.P., I/J/K(r+71) = Flag·(B+T)·0,1/0,5/1·i.P.;
// F75 = Σ = „Aufgestellt"; Zeile 63 = Summen je Fehlerart ÷ Anz.; J64 = Ergebnis;
// Zeilen 75+k, Spalten A–E = Übersicht je Wettkampf. Parität zu iOS `addCachedResults`.
function addCachedResults(map, blocks) {
  const num = (ref) => { const t = map.get(ref); return t && t.kind === 'n' ? Number(t.val) || 0 : 0; };
  const r3 = (v) => Math.round(v * 1000) / 1000;
  const cached = (ref, v) => map.set(ref, { kind: 'c', val: r3(v) });
  let pointsListed = 0;
  for (let r = 4; r <= 62; r++) pointsListed += num('B' + r);
  cached('B63', pointsListed);
  for (let k = 0; k < blocks; k++) {
    const base = 3 + 9 * k;
    const C = colLetter(base), D = colLetter(base + 1), E = colLetter(base + 2), F = colLetter(base + 3),
      G = colLetter(base + 4), H = colLetter(base + 5), I = colLetter(base + 6),
      J = colLetter(base + 7), K = colLetter(base + 8);
    const n = Math.max(1, num(D + '2'));
    let aufgestellt = 0, sumX = 0, sumW = 0, sumB = 0, sumO = 0, s10 = 0, s50 = 0, s100 = 0;
    for (let r = 4; r <= 62; r++) {
      const ip = num(C + r), pts = num('B' + r) + num(D + r);
      const f = pts * ip;
      cached(F + (r + 72), f); aufgestellt += f;
      const d10 = num(I + r) * pts * 0.1 * ip, d50 = num(J + r) * pts * 0.5 * ip, d100 = num(K + r) * pts * ip;
      cached(I + (r + 71), d10); cached(J + (r + 71), d50); cached(K + (r + 71), d100);
      s10 += d10; s50 += d50; s100 += d100;
      sumX += num(E + r); sumW += num(F + r); sumB += num(G + r); sumO += num(H + r);
    }
    const row63 = [[E, sumX * 0.2 / n], [F, sumW * 0.5 / n], [G, sumB / n], [H, sumO * 2 / n], [I, s10 / n], [J, s50 / n], [K, s100 / n]];
    let deductions = 0;
    row63.forEach(([col, v]) => { cached(col + '63', v); deductions += v; });
    const ergebnis = aufgestellt - deductions;
    cached(F + '75', aufgestellt); cached(E + '64', aufgestellt); cached(J + '64', ergebnis);
    cached(K + '73', ergebnis < aufgestellt ? 1 : 0);
    const nm = map.get(E + '1');
    if (nm && nm.kind === 's') map.set('A' + (75 + k), { kind: 'ct', val: nm.val });
    cached('B' + (75 + k), aufgestellt); cached('C' + (75 + k), ergebnis); cached('E' + (75 + k), aufgestellt - ergebnis);
  }
}

// Ersetzt in einem Durchlauf alle vorhandenen Zellen, deren Ref in der Map
// steht — Stil (s="…") bleibt erhalten. Zellen, die nicht in der Map sind,
// bleiben unverändert.
function applyCells(xml, cellMap) {
  return xml.replace(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, (full, ref, attr) => {
    const target = cellMap.get(ref);
    if (!target) return full;
    const sAttr = (attr.match(/ s="\d+"/) || [''])[0];
    if (target.kind === 's') {
      return '<c r="' + ref + '"' + sAttr + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(target.val) + '</t></is></c>';
    }
    // Formel der Vorlage (falls vorhanden) — für Cache-Werte bleibt sie stehen.
    const formula = (full.match(/<f[^>]*\/>|<f[^>]*>[\s\S]*?<\/f>/) || [''])[0];
    if (target.kind === 'c') {
      return '<c r="' + ref + '"' + sAttr + '>' + formula + '<v>' + target.val + '</v></c>';
    }
    if (target.kind === 'ct') {
      return formula
        ? '<c r="' + ref + '"' + sAttr + ' t="str">' + formula + '<v>' + xmlEsc(target.val) + '</v></c>'
        : '<c r="' + ref + '"' + sAttr + ' t="inlineStr"><is><t xml:space="preserve">' + xmlEsc(target.val) + '</t></is></c>';
    }
    return '<c r="' + ref + '"' + sAttr + '><v>' + target.val + '</v></c>';
  });
}

// Entfernt die (nach dem Bearbeiten veraltete) calcChain.xml + ihre Verweise in
// workbook.xml.rels und [Content_Types].xml. Sonst zeigt Excel beim Öffnen einen
// „Inhalt beschädigt – wiederherstellen?"-Dialog. Excel baut die calcChain beim
// Öffnen neu (fullCalcOnLoad ist gesetzt).
function stripCalcChain(files) {
  delete files['xl/calcChain.xml'];
  const rk = 'xl/_rels/workbook.xml.rels';
  if (files[rk]) {
    let s = strFromU8(files[rk]).replace(/<Relationship\b[^>]*Target="calcChain\.xml"[^>]*\/>/g, '');
    files[rk] = strToU8(s);
  }
  const ck = '[Content_Types].xml';
  if (files[ck]) {
    let s = strFromU8(files[ck]).replace(/<Override\b[^>]*PartName="\/xl\/calcChain\.xml"[^>]*\/>/g, '');
    files[ck] = strToU8(s);
  }
}

// Hauptfunktion (Browser): Vorlage holen, befüllen, .xlsm zum Download geben.
export async function exportMauteVorlage({ competitions, athleteName, filename }) {
  if (!(competitions || []).length) throw new Error('Keine Wettkämpfe gewählt');
  const resp = await fetch(VORLAGE_URL);
  if (!resp.ok) throw new Error('Vorlage nicht gefunden (' + resp.status + ')');
  const buf = new Uint8Array(await resp.arrayBuffer());
  const files = unzipSync(buf);

  const sheetKey = 'xl/worksheets/sheet1.xml';
  if (!files[sheetKey]) throw new Error('Vorlage-Struktur unerwartet (sheet1 fehlt)');
  let sheet = strFromU8(files[sheetKey]);
  sheet = applyCells(sheet, buildCellMap(competitions));
  files[sheetKey] = strToU8(sheet);

  // Excel beim Öffnen vollständig neu rechnen lassen (Formeln + Diagramme).
  if (files['xl/workbook.xml']) {
    let wbx = strFromU8(files['xl/workbook.xml']);
    if (/<calcPr[^>]*\/>/.test(wbx)) {
      wbx = wbx.replace(/<calcPr([^>]*?)\/>/, (m, a) => a.includes('fullCalcOnLoad') ? m : '<calcPr' + a + ' fullCalcOnLoad="1"/>');
    }
    files['xl/workbook.xml'] = strToU8(wbx);
  }

  stripCalcChain(files);
  const out = zipSync(files, { level: 6 });
  const blob = new Blob([out], { type: 'application/vnd.ms-excel.sheet.macroEnabled.12' });
  let base = (filename && String(filename).trim())
    || ('Wettkampfstatistik' + (athleteName ? '_' + String(athleteName).replace(/\s+/g, '_') : '')
        + '_' + ((competitions[0] && (competitions[0].date || '').slice(0, 4)) || new Date().getFullYear()));
  base = base.replace(/[\\/:*?"<>|]+/g, '').replace(/\.xlsm$/i, '');
  const fname = base + '.xlsm';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fname;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Für Tests (Node): nur befüllen, Bytes zurückgeben.
export function fillMauteTemplateBytes(templateBytes, { competitions }) {
  const files = unzipSync(new Uint8Array(templateBytes));
  let sheet = strFromU8(files['xl/worksheets/sheet1.xml']);
  sheet = applyCells(sheet, buildCellMap(competitions));
  files['xl/worksheets/sheet1.xml'] = strToU8(sheet);
  if (files['xl/workbook.xml']) {
    let wbx = strFromU8(files['xl/workbook.xml']);
    wbx = wbx.replace(/<calcPr([^>]*?)\/>/, (m, a) => a.includes('fullCalcOnLoad') ? m : '<calcPr' + a + ' fullCalcOnLoad="1"/>');
    files['xl/workbook.xml'] = strToU8(wbx);
  }
  stripCalcChain(files);
  return zipSync(files, { level: 6 });
}
