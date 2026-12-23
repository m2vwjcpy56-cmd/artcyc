// Programm-Blöcke — benannte Ausschnitte eines Programms, die man im Training
// am Stück fährt („Anfang", „Steiger-Teil", „Schluss").
//
// Ruben am 19.12.2026: „Dann neue Funktion Blöcke vom Programm erfassen. Die
// kann man selber nennen und die Übungen auswählen. Wir sollen mehrer
// Möglichkeiten geben. Die Zeit zu hinterlegen. Die Abzüge und ob geklappt
// nicht geklappt."
//
// 1:1-Spiegel von Scoring.swift (ProgramBlock, BlockZeit) und der Regel in
// Scoring.blockUebungGelungen. Was hier gerechnet wird, muss dort genauso
// herauskommen — sonst zeigen die zwei Apps verschiedene Erfolgsquoten.

import { zahlTrenner } from './zahl.js';

/** Zufällige Kennung für einen neuen Block. */
export function blockId() {
  return 'blk_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/**
 * Ein Programm, das es nur wegen eines frei gebauten Blocks gibt.
 *
 * Ruben am 21.12.2026: „Abfrage ob aus Programm oder komplett individuell!!"
 * Ein frei zusammengestellter Block gehoert zu keinem Programm — er bekommt
 * eine Huelle, die nur ihm gehoert und `standalone` traegt. Ueberall, wo
 * „Programme" gemeint sind, faellt sie heraus.
 *
 * Spiegel von `Program.isBlockOnly` (Scoring.swift).
 */
export function istBlockHuelle(p) {
  const b = (p && p.blocks) || [];
  return b.length === 1 && b[0] && b[0].standalone === true;
}

// === Zeit ===

/** Sekunden → „m:ss", mit `zehntel` → „m:ss,z" (Komma oder Punkt nach der Sprache). */
export function zeitText(sek, zehntel = false) {
  // `Number(null)` ist 0 und damit endlich — ohne diese Zeile zeigte eine
  // fehlende Zeit „0:00" statt „–", also eine Null, die niemand gestoppt hat.
  if (sek == null || sek === '') return '–';
  const z = Number(sek);
  if (!Number.isFinite(z) || z < 0) return '–';
  // In Zehnteln rechnen und RUNDEN, nicht abschneiden: 36,8 s sind in
  // Fließkomma 36,799999…, und ein Abschneiden machte daraus „0:36,7".
  // Eine gestoppte Zeit darf nicht kleiner angezeigt werden, als sie war.
  if (zehntel) {
    const t = Math.round(z * 10);
    const m = Math.floor(t / 600), s = Math.floor(t / 10) % 60;
    return m + ':' + String(s).padStart(2, '0') + zahlTrenner() + (t % 10);
  }
  const ganz = Math.round(z);
  return Math.floor(ganz / 60) + ':' + String(ganz % 60).padStart(2, '0');
}

/** Sollzeit: glatte ohne Zehntel („1:30“), krumme mit („1:23,5“), sonst ginge das Zehntel beim Ändern verloren. */
export const sollText = (sek) => zeitText(sek, Math.round(Number(sek) * 10) % 10 !== 0);

/** Mit Vorzeichen, für die Abweichung von der Sollzeit. */
export function zeitAbweichung(sek) {
  if (sek == null || !Number.isFinite(Number(sek))) return '–';
  return (sek < 0 ? '−' : '+') + zeitText(Math.abs(sek), true);
}

/**
 * Eingetipptes „45", „1:30" oder „1:30,5" → Sekunden. null, wenn leer/unlesbar.
 *
 * Null und negative Zeiten gelten als unlesbar: „0" oder „-5" ließ sich bis zum
 * 23.12.2026 sichern und stand dann als „–" in der Liste.
 */
export function zeitLesen(roh) {
  const t = String(roh || '').trim().replace(',', '.');
  if (!t) return null;
  const teile = t.split(':');
  if (teile.length > 2 || teile.some(x => !/^\d+(\.\d*)?$|^\.\d+$/.test(x.trim()))) return null;
  const sek = teile.length === 1 ? Number(teile[0]) : Number(teile[0]) * 60 + Number(teile[1]);
  return Number.isFinite(sek) && sek > 0 ? sek : null;
}

/** Steht etwas im Feld, das sich nicht als Zeit lesen lässt? Dann nicht sichern: es käme als „keine“ an. */
export const zeitUnlesbar = (roh) => String(roh || '').trim() !== '' && zeitLesen(roh) == null;

// === Übungen eines Blocks auflösen ===

/**
 * Die Übungen eines Blocks, über die Übungsnummer verankert.
 *
 * Programm-Übungen haben keine stabile eigene Kennung, nur ihre Stelle in der
 * Liste. Sortiert jemand das Programm um oder löscht eine Übung, zeigt eine
 * gespeicherte Position auf die falsche Übung. Darum steht die Nummer daneben:
 * beim Auflösen entscheidet sie, die Position ist nur der schnelle Weg.
 *
 * Eine Übung, die es im Programm nicht mehr gibt, fällt heraus — sie wird
 * nicht still durch die Nachbarin ersetzt.
 *
 * @returns {{index:number, exercise:object}[]}
 */
export function blockUebungen(program, block) {
  const liste = (program && program.exercises) || [];
  // In der Reihenfolge des Programms: nach dem Verschieben stand sonst im Block noch die alte.
  return stellen(liste, block).filter(i => i >= 0).sort((a, b) => a - b).map(i => ({ index: i, exercise: liste[i] }));
}

/**
 * Welche Übung meint die `n`-te Zeile eines alten Eintrags? Über ihre Nummer, sonst was sie
 * selbst mitbringt. Die Stelle allein gilt nur, wenn die Zeile gar nichts über sich sagt:
 * der Block kann seit damals umgestellt sein.
 */
export function eintragUebung(eintrag, n, uebungen = []) {
  const e = eintrag || {};
  const treffer = e.code && uebungen.find(u => u.exercise.code === e.code);
  if (treffer) return { ...treffer.exercise, points: e.points ?? treffer.exercise.points };
  if (e.name || e.code) return { name: e.name || '', code: e.code || '', points: e.points || 0 };
  return uebungen[n] ? uebungen[n].exercise : {};
}

/** Je Nummer des Blocks ihre Stelle im Programm, -1 = nicht mehr da. */
function stellen(liste, block) {
  const idx = (block && block.idx) || [];
  const vergeben = new Set();
  return ((block && block.codes) || []).map((c, n) => {
    const code = c || '';
    // 1. Steht die Nummer noch an der gemerkten Stelle?
    const i = idx[n];
    const da = Number.isInteger(i) && i >= 0 && i < liste.length
      && (liste[i].code || '') === code && !vergeben.has(i)
      // 2. Sonst die Nummer im Programm suchen (erste noch freie Stelle).
      ? i : liste.findIndex((e, k) => (e.code || '') === code && !vergeben.has(k));
    // 3. Nicht gefunden: die Übung ist aus dem Programm raus.
    if (da >= 0) vergeben.add(da);
    return da;
  });
}

/**
 * Die Blöcke, nachdem die Übung an `stelle` gelöscht wurde: sie fällt heraus, die dahinter
 * rücken nach. Übungen ohne Nummer findet nur ihre Stelle wieder. War es die letzte des
 * Blocks, geht er mit; was damit schon gefahren wurde, bleibt.
 * `liste` = die Übungen VOR dem Löschen.
 */
export function bloeckeOhne(liste, bloecke, stelle) {
  return (bloecke || []).map(b => {
    const wo = stellen(liste, b);
    if (!wo.some(i => i >= stelle)) return b;
    const bleibt = wo.map((_, n) => n).filter(n => wo[n] !== stelle);
    return { ...b,
      idx: bleibt.map(n => (wo[n] < 0 ? (b.idx || [])[n] ?? -1 : wo[n] > stelle ? wo[n] - 1 : wo[n])),
      codes: bleibt.map(n => b.codes[n]) };
  }).filter((b, n) => b === bloecke[n] || b.codes.length > 0);
}

/** Zeigt der Block noch auf dieselben Übungen wie beim Anlegen? Ein leerer zeigt auf keine. */
export function blockIntakt(program, block) {
  const n = ((block && block.codes) || []).length;
  return n > 0 && blockUebungen(program, block).length === n;
}

/** Punkte des Blocks, wenn alle Übungen anerkannt werden. */
export function blockPunkte(program, block) {
  return blockUebungen(program, block).reduce((s, p) => s + Number(p.exercise.points || 0), 0);
}

// === Rubens Erfolgsregel ===

/**
 * Gilt eine Übung im Block-Durchlauf als geklappt?
 *
 * Ruben am 19.12.2026, wörtlich: „alles mehr als 10 % Abzug in der
 * Schwierigkeit, wo mit Sturz gilt als nicht geklappt." Also:
 *
 *  - Sturz (Kreis ○) → nicht geklappt, egal wie der Rest aussieht.
 *  - Schwierigkeitsabzug über 10 % (im Bogen also 50 % oder 100 %) → nicht geklappt.
 *  - Kreuz, Welle, Strich allein → geklappt. Das sind Ausführungsfehler;
 *    die Übung wurde gezeigt, nur nicht sauber.
 *  - Genau 10 % → geklappt, denn „mehr als 10 %" heißt mehr als.
 */
export function blockUebungGelungen(e) {
  if (!e) return true;
  if (Number(e.circle || 0) > 0) return false;
  if (Number(e.schwPct || 0) > 10) return false;
  return true;
}

/**
 * Dürfen die Übungen dieses Durchlaufs einzeln in die Erfolgsquote?
 *
 * Rubens Bedingung: „Nur wenn Abzüge korrekt erfasst." Erfasst heißt: der
 * Fahrer ist den Abzugs-Durchgang durchgegangen, es liegt also für JEDE Übung
 * des Blocks eine Stellung vor. Eine leere Stellung bedeutet dann „sauber
 * gefahren" — wie auf dem Wertungsbogen, wo nur Fehler notiert werden. Fehlen
 * die Stellungen ganz, bleibt der Durchlauf eine reine Zeit-/Gefühlsnotiz und
 * zählt bei den Übungen NICHT mit.
 */
export function blockZaehltEinzeln(entries, anzahlUebungen) {
  return Array.isArray(entries) && anzahlUebungen > 0 && entries.length >= anzahlUebungen;
}

/** Abzug einer Stellung (Ausführung + Schwierigkeit) in Punkten. */
export function stellungAbzug(e, punkte = 0) {
  if (!e) return 0;
  const ausfuehrung = Number(e.cross || 0) * 0.2 + Number(e.wave || 0) * 0.5
    + Number(e.bar || 0) * 1.0 + Number(e.circle || 0) * 2.0;
  const schwierigkeit = (Number(e.schwPct || 0) / 100) * Number(punkte || 0);
  return ausfuehrung + schwierigkeit;
}

/** Gesamtabzug eines Durchlaufs, auf zwei Stellen gerundet. */
export function laufAbzug(entries, uebungen) {
  let summe = 0;
  (entries || []).forEach((e, n) => {
    const pkt = (uebungen && uebungen[n]) ? Number(uebungen[n].exercise.points || 0) : 0;
    summe += stellungAbzug(e, pkt);
  });
  return Math.round(summe * 100) / 100;
}

/**
 * Die vorhandene Übung zu einer Programm-Zeile finden — legt nichts an.
 *
 * Erst über die Übungsnummer, das ist der sichere Anker. Fehlt sie (eigene
 * Übungen dürfen das), zählt nur ein EXAKTER Namenstreffer beim selben
 * Sportler. Namen sind kein verlässlicher Schlüssel, deshalb wird daraus nie
 * eine neue Übung gebaut.
 */
export function findeUebung(exercises, { code, name, athleteId, ownerId }) {
  const liste = exercises || [];
  const eigen = e => e.active !== false
    && (ownerId == null || e.owner_id == null || e.owner_id === ownerId);
  const c = String(code || '').trim().toLowerCase();
  if (c) {
    const passend = liste.filter(e => eigen(e)
      && String(e.uci_code || '').trim().toLowerCase() === c);
    const treffer = passend.find(e => (e.athlete_id || null) === (athleteId || null))
      || passend.find(e => e.athlete_id == null);
    if (treffer) return treffer;
  }
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  const passend = liste.filter(e => eigen(e)
    && String(e.name || '').trim().toLowerCase() === n);
  return passend.find(e => (e.athlete_id || null) === (athleteId || null))
    || passend.find(e => e.athlete_id == null)
    || null;
}

/**
 * Welche Übung meint eine Planzeile bei DIESEM Sportler? Ein Trainer fährt denselben Plan mit
 * mehreren, die Zeile zeigt aber auf die Übung dessen, für den er sie angelegt hat. Hat der
 * Sportler keine eigene, bleibt es wie am iPhone die verknüpfte.
 */
export function planUebung(exercises, id, athleteId, ownerId) {
  const gemeint = (exercises || []).find(e => e.id === id);
  if (!gemeint) return null;
  const aktiv = gemeint.active !== false;
  if (aktiv && athleteId && gemeint.athlete_id === athleteId) return gemeint;
  const erlaubt = exercises.filter(e => (athleteId && e.athlete_id === athleteId)
    || ownerId == null || e.owner_id == null || e.owner_id === ownerId);
  const seine = findeUebung(erlaubt, { code: gemeint.uci_code, name: gemeint.uci_code ? '' : gemeint.name, athleteId });
  return seine && (seine.athlete_id || !aktiv) ? seine : aktiv ? gemeint : null;
}

// ── Zeit oder Geklappt? ───────────────────────────────────────────────
// Die Wahl haengt am Block: manche Bloecke faehrt man auf Zeit, andere nur
// auf „geklappt / nicht geklappt".
// (Ruben, 21.12.2026: „die letzte Einstellung des jeweiligen Blocks bleibt
// immer gespeichert, die Vorauswahl".)
// Spiegel von `BlockModus` in ErfassenView.swift.
const MODUS_KEY = 'artcyc.block-modus.';

/** Der zuletzt benutzte Modus eines Blocks — ohne Eintrag: Zeit. */
export function blockModus(id) {
  try {
    return localStorage.getItem(MODUS_KEY + id) === 'geklappt' ? 'geklappt' : 'zeit';
  } catch { return 'zeit'; }
}

/** Den Modus eines Blocks merken. */
export function blockModusMerken(id, modus) {
  try { localStorage.setItem(MODUS_KEY + id, modus === 'geklappt' ? 'geklappt' : 'zeit'); }
  catch { /* localStorage evtl. blockiert */ }
}

/**
 * Ab so vielen Wertungen davor lohnt der Vergleich nach einem Lauf.
 *
 * Ruben am 19.12.2026: „Das Ganze aber erst, wenn man 10 Wertungen hat."
 */
export const BILANZ_SCHWELLE = 10;

/**
 * Was ein frisch gesicherter Lauf gegen die Läufe davor hergibt — oder null,
 * wenn es noch zu wenig zu vergleichen gibt.
 *
 * Verglichen wird immer gegen den Stand VOR diesem Lauf: sonst zöge die neue
 * Zeit den Schnitt mit, gegen den sie sich messen soll.
 *
 * @param vorher Die Läufe dieses Blocks VOR dem neuen, jüngster zuerst.
 */
export function blockBilanz({ vorher = [], name = '', sollzeit = null,
                              zeit = null, versuche = [] } = {}) {
  if (zeit != null) {
    const zeiten = vorher.map(r => Number(r.seconds))
      .filter(s => Number.isFinite(s) && s > 0);
    if (zeiten.length < BILANZ_SCHWELLE) return null;
    const zehn = zeiten.slice(0, BILANZ_SCHWELLE);
    return {
      name, sollzeit, zeit,
      schnitt10: zehn.reduce((a, b) => a + b, 0) / zehn.length,
      bestzeit: Math.min(...zeiten),
      letzte: zeiten[0],
      neueBestzeit: zeit < Math.min(...zeiten),
      geklappt: null, gesamt: null, quote10: null,
      wertungen: zeiten.length,
    };
  }
  if (!versuche.length) return null;
  const beurteilt = vorher.map(r => r.ok).filter(v => v === true || v === false);
  if (beurteilt.length < BILANZ_SCHWELLE) return null;
  const zehn = beurteilt.slice(0, BILANZ_SCHWELLE);
  return {
    name, sollzeit, zeit: null,
    schnitt10: null, bestzeit: null, letzte: null, neueBestzeit: false,
    geklappt: versuche.filter(v => v === 'success').length,
    gesamt: versuche.length,
    quote10: zehn.filter(Boolean).length / zehn.length,
    wertungen: beurteilt.length,
  };
}
