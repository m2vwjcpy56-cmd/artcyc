// Punkte und Abzüge eines Wertungsbogens — geprüft in docs/wertung-test.mjs.
//
// Bis 23.12.2026 entschied jede Stelle selbst, welche Kampfgerichte sie nimmt. Heraus kamen
// verschiedene Zahlen für denselben Wettkampf: Kampfgericht 3 allein zählte nirgends, die
// Pauschale von Kampfgericht 2 ging verloren. Jetzt fragt jede Stelle `zaehlendeBoegen`.
// Dieselbe Regel steht am iPhone (AppData.swift, Scoring) und in Android (Wertung.kt).
import { programForCompetition } from './bogenkopie.js';
import { aelter } from './datum.js';
import { runde } from './zahl.js';

// Auf Hundertstel, ab der Hälfte auf. Ohne den Ausgleich in `runde` wurde aus 157,835 je nach
// Reihenfolge der Summe 157,83 (Art. 8.1.023: der Schnitt der Kampfgerichte).
const r2 = (x) => runde(x);
const zahl = (x) => Number(x) || 0;

// Abwertung je Fehlergruppe (UCI 8.4.027 ff.)
//   x (Kreuz) = 0,2 Pkt — Fehlergruppe 1a/1b optisch schwach/kurz
//   ~ (Welle) = 0,5 Pkt — Fehlergruppe 1a-1h stark/lang sichtbar
//   | (Strich)= 1,0 Pkt — Fehlergruppe 2 (kurze Bodenberührung etc.)
//   ○ (Kreis) = 2,0 Pkt — Fehlergruppe 3 (Sturz, Bodenstand >1s)
export function calcExerciseDeduction(w) {
  if (!w) return 0;
  return zahl(w.cross) * 0.2 + zahl(w.wave) * 0.5 + zahl(w.bar) * 1.0 + zahl(w.circle) * 2.0;
}

/**
 * Der Randabzug eines Bogens vor der ersten (`pre`) oder nach der letzten Übung (`post`). Stehen auf
 * einer Seite mehrere Zeilen, zählen sie zusammen, so wie calcTableResult sie auch rechnet. Eine
 * abgewählte Zeile kommt nur heraus, wenn es keine andere gibt; sie trägt dann included: false.
 */
export function randzeile(entries, art) {
  const alle = (entries || []).filter(e => e && e.edge === art), an = alle.filter(e => e.included !== false);
  if (an.length < 2) return an[0] || alle[0] || null;
  const summe = (k) => an.reduce((s, e) => s + zahl(e[k]), 0);
  return { ...an[0], cross: summe('cross'), wave: summe('wave'), bar: summe('bar'), circle: summe('circle') };
}

/** Schwierigkeit in Punkten: 10, 50 oder 100 % vom anerkannten Wert (taktische Aufwertung). */
export function calcExerciseSchwierigkeit(w, exercise) {
  if (!w || !exercise) return 0;
  return (zahl(w.schwPct) / 100) * Number(w.taktischePunkte || exercise.points || 0);
}

/** Anerkannter Punktwert: der taktische, wenn einer gesetzt ist, sonst der des Programms. */
export function getAnerkanntePunkte(w, exercise) {
  if (!exercise) return 0;
  const t = zahl(w?.taktischePunkte);
  return t > 0 ? t : zahl(exercise.points);
}

/**
 * Rechnet EINEN Bogen. „Aufgestellt" ist streng die Summe der Programmpunkte; die taktische
 * Aufwertung zählt erst ins Anerkannte und damit ins Ergebnis. Randabzüge (Anfahren, Abfahren)
 * stehen hinter den Übungen und zählen bei der Ausführung mit.
 */
export function calcTableResult(program, entries, schwierigkeit = 0) {
  const exs = program.exercises || [];
  const aufgestellt = exs.reduce((s, ex) => s + zahl(ex.points), 0);
  const anerkannt = exs.reduce((s, ex, i) => s + getAnerkanntePunkte((entries || [])[i], ex), 0);
  let exec = 0;
  let schw = zahl(schwierigkeit); // Pauschale aus Altdaten
  (entries || []).forEach((e, i) => {
    if (!e || e.included === false) return;
    exec += calcExerciseDeduction(e);
    schw += calcExerciseSchwierigkeit(e, exs[i]);
  });
  return {
    aufgestellt: r2(aufgestellt),
    taktBonus: r2(anerkannt - aufgestellt),
    anerkannt: r2(anerkannt),
    abzugAusfuehrung: r2(exec),
    abzugSchwierigkeit: r2(schw),
    abzugGesamt: r2(exec + schw),
    ergebnis: r2(anerkannt - (exec + schw)),
  };
}

/** Hat ein Kampfgericht überhaupt etwas eingetragen? */
export function tableHasContent(tbl) {
  return (tbl || []).some(e => e && (calcExerciseDeduction(e) > 0.0001 || Number(e.schwPct || 0) > 0 || Number(e.taktischePunkte || 0) > 0));
}

/** Zahl der Kampfgerichte, 1 bis 4. Ohne Angabe zwei. */
export const kgZahl = (c) => Math.max(1, Math.min(4, Number(c.kampfgerichte || 2)));

/** So viele Bögen können überhaupt zählen. Was dahinter liegt, ist ein Rest von einem Kampfgericht,
 *  das es nicht mehr gibt. Bei einem Kampfgericht kann alles auf dem zweiten stehen (Altbestand). */
const bogenZahl = (c) => (c.abzug_gesamt ? 2 : Math.max(2, kgZahl(c)));

/**
 * Die EINE Regel, welche Bögen mit welcher Pauschale zählen: für Endergebnis, Abzug je Übung,
 * Statistik, Detailseite, Druck und Export. Geteilt wird danach immer durch kgZahl(c).
 *
 * „Gesamt" (ein Bogen für alle) gilt mit Marker oder wenn höchstens ein Kampfgericht etwas
 * eingetragen hat. Dann zählt der erste gefüllte Bogen. Mit Marker liegt er nie auf dem dritten.
 * Bei einem Kampfgericht kann er auch als zweiter liegen. Ohne Marker sind die Pauschalen je
 * Kampfgericht erfasst und zählen darum beide.
 *
 * @returns {{kg: number|null, platz: number, zeilen: object[], pauschal: number}[]}
 *   kg null = alle Kampfgerichte auf einem Bogen, platz = welche der vier Tabellen (0 bis 3)
 */
export function zaehlendeBoegen(c) {
  const n = kgZahl(c), marker = !!c.abzug_gesamt;
  const alle = [c.table1, c.table2, c.table3, c.table4].map(t => t || []);
  const pauschal = [zahl(c.t1_schwierigkeit), zahl(c.t2_schwierigkeit), 0, 0];
  if (!marker && alle.slice(0, n).filter(tableHasContent).length > 1) {
    return alle.slice(0, n).map((zeilen, i) => ({ kg: i + 1, platz: i, zeilen, pauschal: pauschal[i] }));
  }
  const platz = Math.max(0, alle.slice(0, bogenZahl(c)).findIndex(tableHasContent));
  return [{ kg: null, platz, zeilen: alle[platz], pauschal: pauschal[0] + (!marker && n >= 2 ? pauschal[1] : 0) }];
}

export const isEffectiveGesamt = (c) => zaehlendeBoegen(c)[0].kg === null;

/**
 * Was auf einem Bogen zu Übung i zählt. Nicht dazu gehören abgewählte Zeilen und ein Randabzug,
 * der auf ihrem Platz liegt, weil das Programm länger ist als der Bogen.
 */
export function zeileZu(bogen, i) {
  const e = bogen.zeilen[i];
  return e && e.included !== false && !e.edge ? e : null;
}

/**
 * Schwierigkeitsstufen einer Zeile: 10, 50 und 100. Bei „Gesamt" steht in schwPct die Summe,
 * 2 × 10 % also als 20; die Einzelwerte stehen in schwHits. Sie gelten nur, solange sie dazu
 * passen (wer danach auf „je Kampfgericht" umstellt, ändert nur die Summe). Fehlen sie, wird
 * die Summe zerlegt.
 */
export function schwStufen(e) {
  const pct = zahl(e?.schwPct);
  const hits = Array.isArray(e?.schwHits) ? e.schwHits.map(Number).filter(v => v > 0) : [];
  if (hits.length && Math.abs(hits.reduce((a, b) => a + b, 0) - pct) < 0.001) return hits;
  const teile = [];
  let rest = pct;
  for (const stufe of [100, 50, 10]) while (rest >= stufe) { teile.push(stufe); rest -= stufe; }
  return rest === 0 ? teile : [pct];
}

/**
 * Die Zeile mit einem geänderten Feld. Die Einzelwerte aus „Gesamt" gehören zur alten Summe und
 * gehen mit ihr, wie am iPhone. Blieben sie stehen, zählte es dort weiter die alten Stufen.
 */
export function zeileMit(e, feld, wert) {
  const neu = { ...e, [feld]: wert };
  if (feld === 'schwPct') delete neu.schwHits;
  if (feld === 'taktischePunkte') delete neu.taktHits;
  return neu;
}

/** Das von Hand oder aus dem PDF eingetragene Endergebnis, sonst null. */
export function eingetragenesErgebnis(c) {
  const e = c?.pdf_ref?.endergebnis;
  return e == null || e === '' || !Number.isFinite(Number(e)) ? null : Number(e);
}

/**
 * Nur das Endergebnis ist bekannt, auf keinem Bogen, der zählt, steht etwas. Dann gilt es, und Abzüge gibt
 * es keine anzuzeigen. Ein sauberer Bogen ohne eingetragenes Ergebnis bleibt ein sauberer Bogen.
 */
export const nurEndergebnis = (c) => eingetragenesErgebnis(c) != null
  && !zahl(c.t1_schwierigkeit) && !zahl(c.t2_schwierigkeit)
  && ![c.table1, c.table2, c.table3, c.table4].slice(0, bogenZahl(c)).some(tableHasContent);

/**
 * Es gibt keinen Bogen zu zeigen: nur das Endergebnis ist bekannt, oder auf keiner Tabelle steht
 * eine Zeile. Ohne Zeilen hat niemand gewertet, auch nicht „sauber": bis 23.12.2026 galt so ein
 * Wettkampf mit den vollen Punkten des Programms. Dieselbe Regel wie `hatZeilen` am iPhone.
 */
export const ohneBogen = (c) => nurEndergebnis(c)
  || ![c.table1, c.table2, c.table3, c.table4].some(t => t?.length > 0);

/** Ein Programm ohne Übungen zählt wie keines: Es bliebe nur der Abzug übrig, als Ergebnis −0,1. */
const mitUebungen = (program, c) => [program, programForCompetition(c, null)].find(p => p?.exercises?.length > 0) || null;

/** Endergebnis: Schnitt der Kampfgerichte, bei „Gesamt" anerkannt − Abzug ÷ Anzahl. null, wenn unbekannt. */
export function compFinalScore(program, c) {
  program = mitUebungen(program, c);
  if (!program || ohneBogen(c)) return eingetragenesErgebnis(c);
  const n = kgZahl(c), b = zaehlendeBoegen(c);
  const r = b.map(x => calcTableResult(program, x.zeilen, x.pauschal));
  return r2(b[0].kg === null ? r[0].anerkannt - r[0].abzugGesamt / n : r.reduce((s, x) => s + x.ergebnis, 0) / n);
}

/** Abzug, wie er ins Endergebnis eingeht. null, wenn keiner erfasst ist. */
export function compTotalDeduction(program, c) {
  program = mitUebungen(program, c);
  if (!program || ohneBogen(c)) return null;
  return r2(zaehlendeBoegen(c).reduce((s, x) => s + calcTableResult(program, x.zeilen, x.pauschal).abzugGesamt, 0) / kgZahl(c));
}

/** Abzug je Übung, über die Kampfgerichte gemittelt. Leer, wenn keiner erfasst ist. */
export function compExerciseDeductions(program, c) {
  if (!program || ohneBogen(c)) return [];
  const n = kgZahl(c), b = zaehlendeBoegen(c);
  return (program.exercises || []).map((ex, i) => r2(b.reduce((s, x) => {
    const e = zeileZu(x, i);
    return s + calcExerciseDeduction(e) + calcExerciseSchwierigkeit(e, ex);
  }, 0) / n));
}

/** Ø Abzug je Übung in einem Wettkampf, für „Ø −x/Übung". null, wenn nicht berechenbar. */
export function compAvgDeductionPerExercise(program, c) {
  const arr = compExerciseDeductions(program, c);
  return arr.length ? r2(arr.reduce((a, b) => a + b, 0) / arr.length) : null;
}

const uebungsName = (n) => (n || '').toLowerCase().replace(/\s+/g, ' ').replace(/[ .]+$/, '').trim();
const uebungsNr = (n) => String(n || '').trim().toLowerCase();

/**
 * Ist das im Programm diese Übung? Nummern werden nur verglichen, wenn beide Seiten eine haben,
 * sonst entscheidet der Name. Die Punkte nicht: sie ändern sich mit dem Reglement.
 */
export function istUebung(exercise, ex) {
  const a = uebungsNr(exercise.uci_code), b = uebungsNr(ex.code);
  if (a && b) return a === b;
  const n = uebungsName(exercise.name);
  return !!n && n === uebungsName(ex.name);
}

/** Abzug aus Zeichen und Schwierigkeitspunkten, wie `avg`, die Statistik und die Rangliste sie tragen. */
export const abzugVon = (x) => calcExerciseDeduction(x) + zahl(x.schwPts);

/** Zeichen einer Übung auf den zählenden Bögen, zusammen und je Kampfgericht gemittelt. */
function zeichenVon(boegen, n, ex, i) {
  const zellen = boegen.map(b => zeileZu(b, i)).filter(Boolean);
  const summe = (f) => zellen.reduce((s, e) => s + zahl(e[f]), 0);
  const sum = { cross: summe('cross'), wave: summe('wave'), bar: summe('bar'), circle: summe('circle'), schwPct: summe('schwPct') };
  const avg = Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / n]));
  avg.schwPts = zellen.reduce((s, e) => s + calcExerciseSchwierigkeit(e, ex), 0) / n;
  return { zellen, sum, avg, stufen: zellen.flatMap(schwStufen) };
}

// „Höchste Abzüge", wie in der Wettkampfstatistik-Vorlage: Ø Abzug pro Übung über alle
// Wettkämpfe, absteigend — plus Trainings-Erfolgsquote zum Vergleich, Abzugs-Serie und
// Schwierigkeits-Histogramm. Platzhalter-Namen („Übung 12") werden über die Punktfolge
// hergeleitet; Einträge ohne Nummer werden mit gleichnamigen MIT Nummer zusammengeführt
// (sonst taucht dieselbe Übung doppelt auf).
// Abzug heißt hier wie im Endergebnis: Ausführung und Schwierigkeit.
const OHNE_NAMEN = 'übung';   // sammelt Zeilen ohne Namen, hinaus geht ein leerer Name

/**
 * Trainings für Quoten. Versuche, die beim Fahren eines Blocks entstanden, zählen nur im Block und
 * nicht bei der einzelnen Übung (Festlegung vom 21.12.2026). Zum Löschen, Speichern und für den
 * Papierkorb immer die volle Liste nehmen.
 */
export const ohneBlockVersuche = (sessions) => (sessions || []).filter(s => !s.blockRunId && !s.block_run_id);

export function calcDeductionRanking(programs, competitions, exercises, sessions) {
  const isPlaceholder = (n) => /^übung\s*\d+$/i.test((n || '').trim());
  const programMap = new Map((programs || []).map(p => [p.id, p]));
  const sigOf = (p) => (p.exercises || []).map(e => Number(e.points || 0).toFixed(2)).join(',');

  // Herleitung: Programme mit identischer Punktfolge = dasselbe Programm →
  // Platzhalter übernehmen den Namen derselben Position eines benannten Programms.
  const derived = new Map();
  (programs || []).forEach(p => {
    const sig = sigOf(p);
    (p.exercises || []).forEach((ex, idx) => {
      const n = (ex.name || '').trim();
      if (n && !isPlaceholder(n) && !derived.has(sig + '|' + idx)) derived.set(sig + '|' + idx, n);
    });
  });
  const resolvedName = (ex, idx, sig) => {
    const n = (ex.name || '').trim();
    if (!n || isPlaceholder(n)) return derived.get(sig + '|' + idx) || (n || OHNE_NAMEN);
    return n;
  };
  const boegenMitProgramm = (competitions || []).map(comp => ({ comp, program: programForCompetition(comp, programMap) }))
    .filter(x => x.program && x.program.exercises && !ohneBogen(x.comp));

  // Pass 1: Name→Nummer, damit nummernlose Einträge zur Nummern-Gruppe finden.
  const codeByName = new Map();
  for (const { program } of boegenMitProgramm) {
    const sig = sigOf(program);
    program.exercises.forEach((ex, idx) => {
      const code = uebungsNr(ex.code);
      if (code) codeByName.set(uebungsName(resolvedName(ex, idx, sig)), code);
    });
  }

  // Pass 2: Aggregation (Fehlerbild, Histogramm, Serie).
  const acc = new Map();
  for (const { comp, program } of boegenMitProgramm) {
    const sig = sigOf(program);
    const seen = new Set();
    const dedThis = new Map();
    const n = kgZahl(comp), boegen = zaehlendeBoegen(comp);
    program.exercises.forEach((ex, idx) => {
      const name = resolvedName(ex, idx, sig);
      const nk = uebungsName(name);
      if (!nk) return;
      const key = uebungsNr(ex.code) || codeByName.get(nk) || nk;
      let s = acc.get(key);
      if (!s) { s = { key, name, mitNummer: !!(uebungsNr(ex.code) || codeByName.get(nk)), competitions: 0, cross: 0, wave: 0, bar: 0, circle: 0, schwPts: 0, schwPctHist: {}, series: [] }; acc.set(key, s); }
      if (isPlaceholder(s.name) && !isPlaceholder(name)) s.name = name;
      // Über die Kampfgerichte MITTELN, nicht summieren: alle bewerten dieselbe Kür.
      const z = zeichenVon(boegen, n, ex, idx);
      for (const k of ['cross', 'wave', 'bar', 'circle', 'schwPts']) s[k] += z.avg[k];
      z.stufen.forEach(p => { s.schwPctHist[p] = (s.schwPctHist[p] || 0) + 1; });
      dedThis.set(key, (dedThis.get(key) || 0) + abzugVon(z.avg));
      if (!seen.has(key)) { s.competitions += 1; seen.add(key); }
    });
    for (const [key, ded] of dedThis) acc.get(key).series.push({ comp, date: comp.date || '', created: comp.created, ded });
  }

  const exByKey = new Map(), nachName = { mit: new Map(), ohne: new Map() };
  // Bei gleicher Nummer die aktive vor der archivierten, wie bei der Auswahl und am iPhone.
  const archiviert = e => (e.active === false ? 1 : 0);
  [...(exercises || [])].sort((a, b) => archiviert(a) - archiviert(b)).forEach(e => {
    const key = uebungsNr(e.uci_code) || uebungsName(e.name), name = uebungsName(e.name);
    if (key && !exByKey.has(key)) exByKey.set(key, e);
    // Der Name verbindet nur, wenn eine Seite keine Nummer hat. (iPhone: `StatSuche`)
    const fach = uebungsNr(e.uci_code) ? nachName.mit : nachName.ohne;
    if (name && !fach.has(name)) fach.set(name, e);
  });
  const bySessions = new Map();
  ohneBlockVersuche(sessions).forEach(s => {
    if (!s.exerciseId) return;
    let r = bySessions.get(s.exerciseId);
    if (!r) { r = { total: 0, success: 0 }; bySessions.set(s.exerciseId, r); }
    (s.entries || []).forEach(x => { r.total += 1; if (x === 'success') r.success += 1; });
  });
  return [...acc.values()]
    .map(s => {
      s.series.sort(aelter);
      const n = uebungsName(s.name), ex = exByKey.get(s.key) || nachName.ohne.get(n) || (s.mitNummer ? null : nachName.mit.get(n));
      const tr = ex ? bySessions.get(ex.id) : null;
      return { ...s, name: s.name === OHNE_NAMEN ? '' : s.name, uebungId: ex?.id || null, avgDeduction: abzugVon(s) / s.competitions,
               trainingRate: tr && tr.total > 0 ? Math.round(tr.success / tr.total * 100) : null };
    })
    .filter(s => s.avgDeduction > 0)
    .sort((a, b) => b.avgDeduction - a.avgDeduction);
}

/** Jede Stelle, an der die Übung gewertet wurde: [Wettkampf, Übung im Programm, Zeichen]. */
function* wertungenZu(exercise, programs, competitions) {
  const programMap = new Map((programs || []).map(p => [p.id, p]));
  for (const comp of (competitions || [])) {
    const program = programForCompetition(comp, programMap);
    if (!program || !program.exercises || ohneBogen(comp)) continue;
    const n = kgZahl(comp), boegen = zaehlendeBoegen(comp);
    for (const [i, ex] of program.exercises.entries()) {
      if (istUebung(exercise, ex)) yield [comp, ex, zeichenVon(boegen, n, ex, i)];
    }
  }
}

/** Wettkampf-Statistik einer Übung: Zeichen und Punkte je Wettkampf über die KG gemittelt. */
export function calcExerciseCompetitionStats(exercise, programs, competitions) {
  const stats = {
    cross: 0, wave: 0, bar: 0, circle: 0,
    schwPctSum: 0,                     // Summe Schwierigkeits-Abwertung in % über alle Stellungen
    schwPts: 0,                        // Abwertung in PUNKTEN — vom anerkannten Wert (taktische
                                       // Aufwertung). Prozente allein reichen nicht: 50 % sind
                                       // je nach Aufwertung ein anderer Punktbetrag.
    schwPctNonZero: 0,                 // Anzahl Abwertungen
    schwPctHist: {},                   // { '10': 2, '50': 1, '100': 3, ... } — Häufigkeit pro %-Stufe
    taktSum: 0,                        // Summe anerkannte taktische Punktzahl
    taktCount: 0,                      // Anzahl Stellungen mit taktischer Aufwertung
    taktHist: {},                      // { '3.7': 2, '3.5': 1, ... } — Häufigkeit pro Punkt-Wert
    count: 0, wettkaempfe: 0
  };
  if (!exercise) return stats;
  const dabei = new Set();
  for (const [comp, , z] of wertungenZu(exercise, programs, competitions)) {
    dabei.add(comp);
    for (const k of ['cross', 'wave', 'bar', 'circle', 'schwPts']) stats[k] += z.avg[k];
    stats.schwPctSum += z.sum.schwPct;
    stats.schwPctNonZero += z.stufen.length;
    z.stufen.forEach(p => { stats.schwPctHist[p] = (stats.schwPctHist[p] || 0) + 1; });
    z.zellen.map(e => zahl(e.taktischePunkte)).filter(t => t > 0).forEach(t => {
      stats.taktSum += t;
      stats.taktCount += 1;
      const tk = t.toFixed(1);
      stats.taktHist[tk] = (stats.taktHist[tk] || 0) + 1;
    });
    stats.count += z.zellen.length;
  }
  stats.wettkaempfe = dabei.size;
  return stats;
}

/**
 * Je Wettkampf, in dem die Übung vorkommt, eine Zeile mit den Zeichen — für „Pro Wettkampf" und
 * das Kennzahl-Diagramm. `sum*` = alle Zeichen der zählenden Bögen, `avg` = je KG gemittelt.
 */
export function exerciseCompRows(exercise, programs, comps) {
  const result = [];
  for (const [competition, , z] of wertungenZu(exercise, programs, comps)) {
    result.push({
      competition,
      sumCross: z.sum.cross, sumWave: z.sum.wave, sumBar: z.sum.bar, sumCircle: z.sum.circle,
      maxSchwPct: Math.max(0, ...z.stufen),
      maxTakt: Math.max(0, ...z.zellen.map(e => zahl(e.taktischePunkte))),
      avg: z.avg,
    });
  }
  return result.sort((a, b) => aelter(b.competition, a.competition));
}

/** Eine Übung im Wettkampf, für ihre Feedback-Seite: Anzahl, Ø Abzug und der letzte. Trainings zählen
 *  nicht. null ohne Wettkampf. Steht die Übung zweimal im Programm, zählt der Wettkampf einmal. */
export function uebungImWettkampf(exercise, programs, competitions) {
  const nur = (competitions || []).filter(c => (c.kind || 'wettkampf') !== 'training');
  const je = (liste) => { const s = calcExerciseCompetitionStats(exercise, programs, liste); return s.wettkaempfe ? abzugVon(s) / s.wettkaempfe : 0; };
  const zeilen = exerciseCompRows(exercise, programs, nur);
  if (!zeilen.length) return null;
  const letzter = zeilen[0].competition;
  return { n: new Set(zeilen.map(z => z.competition)).size, schnitt: je(nur), letzter, abzug: je([letzter]) };
}

/** Der Name ohne das Datum, das die App an gefahrene Programme hängt („Kür · 20.12.26“). Im Kopf steht
 *  es schon in der zweiten Zeile. */
export function nameOhneDatum(name) {
  const n = (name || '').trim();
  // Importe von früher tragen teils eine Feldbeschriftung als Namen („Datum/Ort:“).
  return n.endsWith(':') ? '' : n.replace(/ · \d{1,2}\.\d{1,2}\.\d{2,4}$/, '').trim();
}

const KEINE_ZEICHEN = { cross: 0, wave: 0, bar: 0, circle: 0, schw10: 0, schw50: 0, schw100: 0, takt: 0 };
/** Die getippten Zeichen EINER Zeile (Übung oder Randabzug), Abwertungen je Stufe. */
export function entryMarks(e, ex) {
  const t = { ...KEINE_ZEICHEN };
  if (!e) return t;
  for (const k of ['cross', 'wave', 'bar', 'circle']) t[k] = zahl(e[k]);
  schwStufen(e).forEach(h => { if (h === 10) t.schw10++; else if (h === 50) t.schw50++; else if (h === 100) t.schw100++; });
  const th = (e.taktHits || []).map(Number).filter(v => v > 0);
  if (th.length) t.takt = th.length;
  else if (zahl(e.taktischePunkte) > zahl(ex?.points) + 0.001) t.takt = 1;
  return t;
}
export const marksAny = (t) => Object.values(t).some(n => n > 0);
/** Alle Zeichen eines Bogens, vor der ersten und nach der letzten Übung eingeschlossen. */
export function bogenZeichen(zeilen, program) {
  const s = { ...KEINE_ZEICHEN };
  (zeilen || []).forEach((e, i) => {
    if (!e || e.included === false) return;
    const m = entryMarks(e, e.edge ? null : (program?.exercises || [])[i]);
    for (const k of Object.keys(s)) s[k] += m[k];
  });
  return s;
}

/** Abzug für Listen und „Geringster Abzug“: aus dem Bogen, sonst der Schnitt der zwei aus dem PDF. */
export function wettkampfAbzug(program, c) {
  const ref = c.pdf_ref || {};
  return compTotalDeduction(program, c)
    ?? (ref.kg1_gesamt != null && ref.kg2_gesamt != null ? r2((Number(ref.kg1_gesamt) + Number(ref.kg2_gesamt)) / 2) : null);
}

/**
 * Was die Seite eines Wettkampfs zeigt (Bauvorlage 10.1 und 10.2). Jede Zahl kommt aus derselben
 * Rechnung wie in Listen und Statistik, keine wird als Differenz der anderen gebildet.
 *
 * `art`: 'einzeln' (je Kampfgericht ein Bogen), 'eins' (nur eines), 'gesamt' (mehrere auf einem Bogen),
 * 'pdf' (Zahlen aus dem PDF, das Programm fehlt), 'ergebnis' (nur das Endergebnis), 'ohneBogen' (Programm,
 * aber nichts gewertet), 'leer'. `richter`: je Kampfgericht `{ nr, ergebnis, abzug, rechnung, zeichen }`,
 * ohne Eintrag ist `ergebnis` null; es zählt im Endergebnis trotzdem mit. `bogen`: der eine Bogen.
 */
export function wertungsbild(program, c) {
  const p = mitUebungen(program, c), ergebnis = compFinalScore(p, c), n = kgZahl(c);
  const ref = c.pdf_ref || {}, da = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const basis = { ergebnis, n, aufgestellt: null, taktisch: null, abzug: null, ziel: zahl(c.target_score) || null, richter: [], bogen: null };
  if (!p) {
    if (ergebnis == null) return { ...basis, art: 'leer' };
    // Von Hand eingetragen steht nur das Endergebnis da, aus einem PDF kommt immer mehr mit.
    if (!Object.entries(ref).some(([k, v]) => v != null && /^(aufgestellt|kg\d_)/.test(k))) return { ...basis, art: 'ergebnis' };
    const richter = [1, 2, 3, 4].map(nr => ({ nr, ergebnis: da(ref[`kg${nr}_ausgefahren`]), abzug: da(ref[`kg${nr}_gesamt`]) })).filter(x => x.ergebnis != null);
    return { ...basis, art: 'pdf', richter };
  }
  basis.aufgestellt = r2((p.exercises || []).reduce((s, ex) => s + zahl(ex.points), 0));
  if (ohneBogen(c)) return { ...basis, art: ergebnis == null ? 'ohneBogen' : 'ergebnis' };
  const boegen = zaehlendeBoegen(c), rechnung = boegen.map(b => calcTableResult(p, b.zeilen, b.pauschal));
  basis.taktisch = r2(rechnung.reduce((s, r) => s + r.taktBonus, 0) / rechnung.length);
  basis.abzug = compTotalDeduction(p, c);
  const zeichen = boegen.map(b => bogenZeichen(b.zeilen, p));
  if (boegen[0].kg === null) return { ...basis, art: n > 1 ? 'gesamt' : 'eins', bogen: { rechnung: rechnung[0], zeichen: zeichen[0] } };
  return { ...basis, art: 'einzeln', richter: boegen.map((b, i) => {
    const leer = !tableHasContent(b.zeilen) && !b.pauschal;
    return { nr: b.kg, ergebnis: leer ? null : rechnung[i].ergebnis, abzug: leer ? null : rechnung[i].abzugGesamt, rechnung: rechnung[i], zeichen: zeichen[i] };
  }) };
}

/**
 * Die Übungen eines Bogens mit EINER Zahl rechts (Bauvorlage 10.4): der mittlere Abzug aller
 * Kampfgerichte. Zusammen erfasst bleibt es der ganze Abzug. `zeilen`: je Bogen, der etwas abgezogen
 * hat, `{ kg, abzug, zeichen, prozent }`; kg ist null, wenn es nur einen gibt. `rand`: vor der ersten
 * (`pre`) und nach der letzten Übung (`post`), nur wenn dort etwas steht.
 */
export function uebungsZeilen(program, c) {
  const ohne = ohneBogen(c), boegen = ohne ? [] : zaehlendeBoegen(c), viele = boegen.length > 1;
  const eine = (zu, ex) => {
    const w = boegen.map(b => ({ kg: b.kg, e: zu(b) })), einzeln = w.map(({ kg, e }) => ({
      kg: viele ? kg : null, abzug: r2(calcExerciseDeduction(e) + calcExerciseSchwierigkeit(e, ex)), zeichen: entryMarks(e, ex), prozent: e ? schwStufen(e) : [] }));
    const summe = w.reduce((s, { e }) => s + calcExerciseDeduction(e) + calcExerciseSchwierigkeit(e, ex), 0);
    // Der taktische Wert kann je Kampfgericht verschieden sein: der erste, der vom Programm abweicht.
    const takt = w.map(({ e }) => zahl(e?.taktischePunkte)).find(v => v > 0 && v !== zahl(ex?.points)) || null;
    return { abzug: ohne ? null : r2(summe / (viele ? kgZahl(c) : 1)), takt, zeilen: einzeln.filter(x => x.abzug > 0) };
  };
  const rand = (art) => { const x = eine(b => { const e = randzeile(b.zeilen, art); return e?.included === false ? null : e; }, null); return x.abzug > 0 ? x : null; };
  return { uebungen: (program?.exercises || []).map((ex, i) => ({ ex, nr: Number(ex.nr) || i + 1, ...eine(b => zeileZu(b, i), ex) })), pre: rand('pre'), post: rand('post') };
}
