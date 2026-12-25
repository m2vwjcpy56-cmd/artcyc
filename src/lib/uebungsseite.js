// Die Seite einer Übung: was in welchem Zeitraum steht. Nur rechnen, keine Texte, keine Farben.
// Geprüft in docs/uebungsseite-test.mjs.
import { aelter, tagISO } from './datum.js';
import { einzelne } from './trainingstage.js';

/** Zeiträume in Tagen. `total` hat keinen. Das iPhone zählt 90 und 180 Tage, das bleibt so. */
export const UEBUNG_TAGE = { '4w': 28, '3m': 91, '6m': 183 };
// Kalendertage, nicht 24 Stunden: Über die Zeitumstellung hinweg wäre es abends sonst der Tag daneben.
const vor = (heute, tage) => tagISO(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() - tage));
/** Der erste Tag des Zeitraums, bei „Gesamt“ leer. */
export const zeitraumAb = (zeit, heute = new Date()) => (UEBUNG_TAGE[zeit] ? vor(heute, UEBUNG_TAGE[zeit]) : '');
export const imZeitraum = (liste, zeit, heute = new Date()) => { const ab = zeitraumAb(zeit, heute); return ab ? (liste || []).filter(x => (x.date || '') >= ab) : liste || []; };

const anteil = (n, von) => (von > 0 ? Math.round(n / von * 100) : null);
const summe = (liste) => liste.reduce((a, s) => ({ success: a.success + s.success, third: a.third + s.third, fail: a.fail + s.fail, total: a.total + s.total }), { success: 0, third: 0, fail: 0, total: 0 });
/** Montag der Woche. */
const woche = (tag) => { const d = new Date(tag + 'T00:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return tagISO(d); };

/** Die Trainings einer Übung mit ihren Zahlen, das neueste zuerst. Ohne Versuch zählt keines, aus einem
 *  Block auch nicht. `seil`: null alle, sonst nur mit oder nur ohne. */
export function uebungsTrainings(sessions, exerciseId, seil = null) {
  return einzelne(sessions).filter(s => s.exerciseId === exerciseId && (seil === null || s.withRope === seil)).map(s => {
    const e = s.entries || [], z = (art) => e.filter(x => x === art).length;
    return { session: s, date: s.date || '', created: s.created, total: e.length, success: z('success'), third: z('third'), fail: z('fail'), rate: anteil(z('success'), e.length) };
  }).filter(s => s.total > 0).sort((a, b) => aelter(b, a));
}

/**
 * Erfolgsquote und Verlauf in einem Zeitraum. `liste` kommt aus `uebungsTrainings`.
 * `veraenderung`: Prozentpunkte gegen den gleich langen Zeitraum davor, null ohne Vergleich.
 * `verlauf`: je Woche (4 Wochen) oder je Monat die Anteile in Prozent, der älteste zuerst; `anzahl`: gezählt.
 * `seit`: Prozentpunkte vom ersten bis zum letzten Monat, nur bei „Gesamt“ und erst ab zwei Monaten.
 */
export function uebungsZahlen(liste, zeit = 'total', heute = new Date()) {
  const ab = zeitraumAb(zeit, heute), drin = imZeitraum(liste, zeit, heute), z = summe(drin);
  const quote = anteil(z.success, z.total);
  const davor = ab ? summe(liste.filter(s => s.date >= vor(heute, 2 * UEBUNG_TAGE[zeit]) && s.date < ab)) : null;
  const vorher = davor && anteil(davor.success, davor.total);
  const topf = new Map();
  for (const s of [...drin].reverse()) {
    if (!s.date) continue;
    const key = zeit === '4w' ? woche(s.date) : s.date.slice(0, 7);
    topf.set(key, summe([topf.get(key) || { success: 0, third: 0, fail: 0, total: 0 }, s]));
  }
  const verlauf = [...topf].sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, b]) => ({ key, total: b.total, anzahl: b, success: anteil(b.success, b.total), third: anteil(b.third, b.total), fail: anteil(b.fail, b.total) }));
  return {
    sessions: drin, versuche: z.total, anzahl: z, quote,
    anteil: { success: quote, third: anteil(z.third, z.total), fail: anteil(z.fail, z.total) },
    vergleichbar: !!ab, vorher, veraenderung: quote != null && vorher != null ? quote - vorher : null,
    verlauf, seit: !ab && verlauf.length >= 2 ? { punkte: verlauf.at(-1).success - verlauf[0].success, monat: verlauf[0].key } : null,
  };
}

const text = (x) => String(x || '').trim();
/**
 * Feedback zu einer Übung, und getrennt davon das allgemeine zu ihrer Grundübung. Die beiden werden nie
 * zusammengezählt. `ex`: `{ id, code, namen, grund }`, `kern`: Name ohne Umdrehungen und Tippfehler, denn
 * die Altdaten tragen nur einen Namen.
 */
export function feedbackZuUebung(alle, { id, code, namen, grund, istGrund = false }, kern) {
  const kerne = namen.map(kern).filter(Boolean);
  const allgemein = (f) => !!grund && f.base_code === grund && !f.exercise_ref && !text(f.exercise_code);
  const eigene = (alle || []).filter(f => (id && f.exercise_ref === id) || (text(code) && text(f.exercise_code) === text(code))
    || ((istGrund || !allgemein(f)) && kerne.includes(kern(f.exercise_name))));
  return { eigene, allgemein: grund ? (alle || []).filter(f => f.base_code === grund && !eigene.includes(f)) : [] };
}
