// Welche Programme sind dasselbe? Für das Zusammenführen von Doppelten und beim Anlegen.
// Geprüft in docs/programme-test.mjs, am iPhone removableDuplicatePrograms und
// findMatchingOwnProgram (AppData.swift).
import { istBlockHuelle } from './bloecke.js';

// Gruppen-Schlüssel = das, was der Nutzer als „dasselbe Programm" sieht:
// Disziplin + Name + Übungszahl + Gesamtpunktzahl. Ohne Namen fällt es auf die
// Code-/Punktfolge zurück. So werden auch Programme als doppelt erkannt, die
// der Scan minimal unterschiedlich gelesen hat (z. B. 3× „1er Elite Frauen ·
// 30 Übungen · 187.60").
// Nur beim selben Sportler: dasselbe Programm für einen zweiten ist gewollt.
export function programGroupKey(p) {
  const ex = p.exercises || [];
  if (ex.length === 0) return null;
  const disc = (p.athlete_id || '') + '|' + (p.discipline || '').toLowerCase();
  const total = ex.reduce((s, e) => s + Number(e.points || 0), 0).toFixed(1);
  const name = (p.name || '').trim().toLowerCase();
  if (name) return 'n|' + disc + '|' + name + '|' + ex.length + '|' + total;
  const parts = ex.map(e => (e && e.code ? String(e.code).trim()
    : (Number.isFinite(Number(e && e.points)) && Number(e.points) > 0 ? 'p' + Number(e.points).toFixed(1) : '?')));
  if (parts.some(x => x === '?')) return null;
  return 's|' + disc + '|' + parts.join('>');
}

export function programPointSeq(p) {
  return (p.exercises || []).map(e => Number(e.points || 0).toFixed(2)).join('>');
}
export function programCodeSeq(p) {
  const ex = p.exercises || [];
  if (ex.length === 0) return null;
  const codes = ex.map(e => (e && e.code ? String(e.code).trim() : ''));
  return codes.some(c => !c) ? null : codes.join('>');
}
/** Dieselben Übungen in derselben Reihenfolge? Haben beide lückenlose Nummern, entscheidet allein
 *  die Nummernfolge: 1202f und 1226f sind verschiedene Übungen, auch bei gleichen Punkten. Fehlt
 *  auf einer Seite eine, gilt die Punktfolge. */
function dieselbenUebungen(a, b) {
  const ca = programCodeSeq(a), cb = programCodeSeq(b);
  return ca && cb ? ca.toLowerCase() === cb.toLowerCase() : programPointSeq(a) === programPointSeq(b);
}

// Plant das Entdoppeln der EIGENEN Programme:
//  • gleicher Name und gleiche Summe reichen nicht: Es müssen dieselben Übungen sein. Bis
//    24.12.2026 verschwand sonst ein eigenes Programm, das nur ähnlich war.
//  • von mehreren gleichen bleibt eines (mit Blöcken vor benutzt vor unbenutzt), Wettkämpfe
//    der anderen hängen danach an ihm.
//  • mit eigenen Blöcken oder gefahrenen Blöcken → bleibt immer.
//    Bis 24.12.2026 verschwanden die Blöcke mit dem Programm. Frei gebaute Blöcke sind
//    keine Programme und kommen hier nicht vor.
// Liefert { idMap (entfernt→Survivor, nur umzuhängende), removeIds }.
export function planProgramDedup(programs, competitions, blockRuns, myUserId) {
  const compCount = new Map();
  for (const c of (competitions || [])) if (c.program_id) compCount.set(c.program_id, (compCount.get(c.program_id) || 0) + 1);
  const gefahren = new Set((blockRuns || []).map(r => r.program_id).filter(Boolean));
  const mitBloecken = (p) => (p.blocks || []).length > 0 || gefahren.has(p.id);
  const ph = (p) => (p.exercises || []).filter(e => /^Übung\s*\d+$/.test((e.name || '').trim())).length;
  const groups = new Map();
  for (const p of (programs || [])) {
    if (!ownsProgramForWrite(p, myUserId) || istBlockHuelle(p)) continue;
    const key = programGroupKey(p);
    if (!key) continue;
    let a = groups.get(key); if (!a) { a = []; groups.set(key, a); }
    a.push(p);
  }
  const idMap = new Map();
  const removeIds = new Set();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const bleiben = [];
    for (const p of g.slice().sort((a, b) =>
      (mitBloecken(b) - mitBloecken(a)) || ((compCount.get(b.id) || 0) - (compCount.get(a.id) || 0)) || (ph(a) - ph(b)))) {
      const gleiches = !mitBloecken(p) && bleiben.find(q => dieselbenUebungen(p, q));
      if (!gleiches) { bleiben.push(p); continue; }
      removeIds.add(p.id);
      if (compCount.get(p.id)) idMap.set(p.id, gleiches.id);
    }
  }
  return { idMap, removeIds };
}

/** Eigene Programme: nur die darf man ändern. */
export function ownsProgramForWrite(p, myUserId) {
  // undefined = lokaler Blob (noch nie in der Cloud) → gehört mir.
  // null = verwaistes DB-Programm (Alt-Import, oft von Wettkämpfen referenziert) →
  // NICHT als eigen behandeln, sonst löscht die Duplikat-Bereinigung ein echtes
  // eigenes Programm zugunsten des referenzierten verwaisten „Duplikats" (Datenverlust).
  return p.owner_id === undefined || p.owner_id === myUserId;
}

/**
 * Gibt es dieses neue Programm beim selben Sportler schon? Dieselben Übungen genügen; fehlt auf
 * einer Seite eine Nummer, muss auch der Name gleich sein.
 * Ein frei gebauter Block ist kein Programm und fängt keines ein.
 */
export function gleichesProgramm(programs, neu, myUserId) {
  const klein = (x) => (x || '').trim().toLowerCase();
  const laenge = (p) => (p.exercises || []).length;
  if (istBlockHuelle(neu) || !laenge(neu)) return null;
  return (programs || []).find(p => p.id !== neu.id && ownsProgramForWrite(p, myUserId) && !istBlockHuelle(p)
    && (p.athlete_id || null) === (neu.athlete_id || null) && laenge(p) === laenge(neu)
    && dieselbenUebungen(p, neu) && ((programCodeSeq(neu) && programCodeSeq(p)) || klein(p.name) === klein(neu.name))) || null;
}

/** Ein Bogen, nachdem Übungen zusammengelegt wurden: alle vier Tabellen. Eine fehlende bleibt null.
 *  @param neu Map (alte Kennung → verbliebene) */
export function bogenUmhaengen(c, neu) {
  const um = (tbl) => tbl.map(z => (z && neu.has(z.exerciseId) ? { ...z, exerciseId: neu.get(z.exerciseId) } : z));
  return { ...c, ...Object.fromEntries(['table1', 'table2', 'table3', 'table4'].filter(k => c[k]).map(k => [k, um(c[k])])) };
}

/** Ein Programm aus einem eingelesenen Bogen gehört dem Sportler des Bogens. Ohne Angabe stünde es
 *  bei allen Sportlern des Kontos in der Liste. */
export const programmVon = (p, athleteId) => (p ? { ...p, athlete_id: p.athlete_id || athleteId || null } : p);

/** Programm → Zeile für die Datenbank. Was der Eintrag nicht kennt, fehlt hier: Am Server bleibt es
 *  dann stehen. Eine alte Sicherungsdatei leerte sonst die Blöcke oder hob die Zuordnung auf. */
export const programmZeile = (p) => ({
  name: p.name,
  discipline: p.discipline,
  exercises: p.exercises || [],
  ...('blocks' in p ? { blocks: p.blocks || [] } : {}),
  ...('athlete_id' in p ? { athlete_id: p.athlete_id || null } : {}),
  ...(p.ageClass !== undefined ? { age_class: p.ageClass } : {}),
});
