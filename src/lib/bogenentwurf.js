// Entwurf eines Wertungsbogens (Wettkampf oder Trainings-Durchlauf). Was getippt
// ist, übersteht Weggehen und Neuladen — geprüft in docs/bogenentwurf-test.mjs.
//
// Ein Entwurf gehört zu EINEM Konto, Sportler, einer Art und einem Bogen, und er
// kennt den Stand, von dem er ausging. Bis 23.12.2026 fehlte beides: ein Entwurf
// von letzter Woche ersetzte still die Korrektur vom iPhone, und ein halber
// Wettkampf tauchte im Trainings-Durchlauf wieder auf.

import { kopieVon, gleicheUebungen, zurKopie } from './bogenkopie.js';

const VOR = 'artcyc:wk-draft:v3:';
export const bogenSchluessel = (uid, ath, art, id) => VOR + [uid || 'demo', ath || 'ohne', art, id || 'new'].join(':');

/** Gleicher Inhalt → gleicher Text, egal in welcher Reihenfolge die Felder stehen. */
export const kanon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.fromEntries(Object.keys(v).sort().filter(f => v[f] != null).map(f => [f, v[f]])) : v));

const lies = (key) => { try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; } };
export const loescheBogen = (...keys) => { for (const k of keys) if (k) try { localStorage.removeItem(k); } catch { /* egal */ } };

// Was wirklich eingetragen ist; Nullen und Beiwerk der Zeilen zählen nicht.
const BEIWERK = new Set(['exerciseId', 'code', 'name', 'points', 'nr', 'edge', 'marked']);
const zeilen = (t) => (t || []).map((z, i) => [z?.edge || i, Object.entries(z || {})
  .filter(([k, v]) => !BEIWERK.has(k) && (k === 'included' ? v === false : v && v !== '0'))
  .map(([k, v]) => [k, String(v)]).sort()]).filter(z => z[1].length);
const inhalt = (e) => kanon([e.name || '', e.location || '', e.host || '', e.startNr || '',
  zeilen(e.table1), zeilen(e.table2), zeilen(e.table3), zeilen(e.table4)]);
const LEER = inhalt({});

// Ein Entwurf der Fassung davor: seine Zeilen folgen dem Programm, der Bogen seiner Kopie.
const TABELLEN = ['table1', 'table2', 'table3', 'table4'];
function aufKopie(e, bogen, heute) {
  const kopie = kopieVon(bogen);
  if (!kopie || (e.programId || null) !== (bogen.program_id || null)) return e;
  const neu = TABELLEN.map(k => zurKopie(kopie, heute || kopie, bogen[k], e[k]));
  return neu.every(Boolean) ? { ...e, uebungen: kopie, ...Object.fromEntries(TABELLEN.map((k, i) => [k, neu[i]])) } : e;
}

/**
 * Welcher Entwurf gehört zu diesem Bogen?
 *
 * @param heute  die Übungen des verknüpften Programms, wie sie jetzt sind
 * @returns { key, ausgang, entwurf?, alt?, fragen } — `fragen`: der gesicherte Bogen
 * ist inzwischen ein anderer als der, von dem der Entwurf ausging, oder der Entwurf
 * stammt aus einer älteren Fassung, die das nicht festhielt.
 */
export function bogenEntwurf({ uid, ath, art, bogen, heute }) {
  const key = bogenSchluessel(uid, ath, art, bogen?.id);
  const ausgang = bogen ? kanon(bogen) : null;
  const wieGesichert = (e) => !!bogen && (e.date || '') === (bogen.date || '')
    // Gleiche Abzüge an anderen Übungen sind nicht dasselbe.
    && (!e.uebungen || !kopieVon(bogen) || gleicheUebungen(e.uebungen, kopieVon(bogen)))
    && inhalt(e) === inhalt({ ...bogen, startNr: bogen.start_nr });
  let e = lies(key);
  // Ein neuer Bogen geht nur am selben Tag von selbst weiter. Danach fragt er, nach sieben Tagen ist er weg. (iPhone: `alt`)
  const her = e && !bogen && e._zeit ? Date.now() - e._zeit : 0;
  if (her > 7 * 864e5) { loescheBogen(key); e = null; } else if (her > 864e5) return { key, ausgang, entwurf: e, fragen: true };
  if (e) {
    if (!bogen || e._ausgang === ausgang) return { key, ausgang, entwurf: e, fragen: false };
    if (wieGesichert(e)) { loescheBogen(key); return { key, ausgang, fragen: false }; }
    return { key, ausgang, entwurf: e, fragen: true };
  }
  const alt = bogen ? 'artcyc:wk-draft:v2:' + bogen.id : 'artcyc:wk-draft:new';
  e = lies(alt);
  // „new“ galt früher für jeden Sportler und für beide Arten. Nur ein Wettkampf hat einen Namen.
  if (!e || (!bogen && ((e.athleteId || null) !== (ath || null) || (art === 'training' && (e.name || '').trim())))) return { key, ausgang, fragen: false };
  if (bogen) e = aufKopie(e, bogen, heute);
  // Die alte Fassung schrieb schon beim Öffnen einen — ohne Eingabe ist es keiner.
  if (wieGesichert(e) || (!bogen && inhalt(e) === LEER && !e.pendingNewProgram && !e.importPreview)) {
    loescheBogen(alt); return { key, ausgang, fragen: false };
  }
  return { key, ausgang, entwurf: e, alt, fragen: true };
}

/** Zwei Sportler wurden zusammengeführt: Entwürfe und Tagespuffer ziehen mit um. */
export function verschiebeBoegen(von, nach) {
  try {
    for (const k of Object.keys(localStorage)) {
      if (!/^artcyc:(wk-draft:v3|plantap|plandone|planid):/.test(k) || !k.includes(':' + von + ':')) continue;
      const neu = k.replace(':' + von + ':', ':' + nach + ':');
      if (localStorage.getItem(neu) == null) localStorage.setItem(neu, localStorage.getItem(k));
      localStorage.removeItem(k);
    }
  } catch { /* gesperrter Speicher */ }
}
