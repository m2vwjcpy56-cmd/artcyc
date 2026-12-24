// Ziele je Übung und Seil-Wahl — die reine Rechnung, ohne Oberfläche.
//
// Simon Vogel am 21.12.2026: zwei Ziele je Übung, eins mit und eins ohne Seil.
//
// Drei Plätze je Übung: egal (null), mit (true), ohne Seil (false). Je Platz
// höchstens EIN offenes Ziel — so steht es auch im Index `goals_aktiv_einmalig`
// (Migration 20261223_ziele_je_seil.sql). „Egal" darf neben den anderen stehen:
// jedes Ziel hat sein eigenes Fenster, innerhalb eines Ziels zählt nichts doppelt.
//
// Muss zu ArtCyc/Goals.swift passen, sonst zeigen die zwei Apps Verschiedenes.
import { istAblehnung } from './warteschlange.js';

export const ZIEL_PLAETZE = [null, true, false];
export const zielPlatz = (g) => (g.rope === true ? true : g.rope === false ? false : null);

/**
 * Die Trainings, die für ein Ziel zählen. Streng wie in der Statistik: Ein
 * Training ohne Seil-Angabe gehört nur zu „egal", nicht zu „ohne Seil".
 */
export function zielSessions(sessions, exerciseId, rope) {
  return (sessions || [])
    .filter(s => s.exerciseId === exerciseId)
    .filter(s => rope == null || s.withRope === rope);
}

/** Je Platz EIN Ziel: das offene gewinnt, sonst das zuletzt erreichte. */
export function zieleJeUebung(liste, exerciseId) {
  const alle = (liste || []).filter(g => g.exercise_id === exerciseId && (g.stage || 'einzeln') === 'einzeln');
  return ZIEL_PLAETZE.map(p => {
    const hier = alle.filter(g => zielPlatz(g) === p);
    return hier.find(g => !g.achieved_at)
      || hier.sort((a, b) => b.achieved_at.localeCompare(a.achieved_at))[0];
  }).filter(Boolean);
}

/** undefined = nichts frei. ⚠️ `false` ist ein gültiger Platz, also immer gegen undefined prüfen. */
export const freierSeilPlatz = (ziele) => [true, false].find(p => !ziele.some(g => zielPlatz(g) === p));

/** Das Ziel für eine Plan-Zeile: genau diese Seil-Wahl, sonst „egal". Nie das der anderen. */
export function zielFuerZeile(ziele, exercise, rope) {
  if (!exercise.has_rope_variant) return ziele[0] || null;
  return ziele.find(g => zielPlatz(g) === !!rope) || ziele.find(g => zielPlatz(g) === null) || null;
}

/** Vorschlag für die Zielquote: der nächste Fünfer über der heutigen, 90 bis 100. Bei 90 % wäre
 *  ein Ziel von 90 sofort erreicht. */
export const zielVorschlag = (quote) => Math.min(100, Math.max(90, 5 * Math.floor((quote ?? 0) / 5) + 5));

/**
 * Was unter der Zielkarte zur Hochrechnung steht: der Wert, wie viele Trainingswochen dafür noch
 * fehlen, oder keins von beiden. Ohne laufende Frist oder ohne Quote gibt es nichts zu sagen.
 * Und sie schweigt, wenn sie dem Satz darüber widerspricht: „vor Plan“ und trotzdem unter dem
 * Ziel, oder umgekehrt. Beide rechnen aus verschiedenen Versuchen.
 *
 * @param punkte  Abstand zur Plan-Linie, null ohne Plan
 */
export function hochrechnung({ tage, quote, punkte, ziel, wert, fehlen }) {
  if (!(tage > 0) || quote == null) return { wert: null, fehlen: 0 };
  if (wert != null && punkte != null && (punkte >= 0) !== (wert >= ziel)) return { wert: null, fehlen: 0 };
  return { wert, fehlen };
}

// === „Erreicht“ ===

/** Ändert sich eins davon, ist es ein anderes Ziel, und „Erreicht“ gilt nicht mehr. */
export const ZIEL_MERKMALE = ['created_at', 'target_rate', 'due_date', 'counting', 'rope'];

/** Ohne Netz erreicht: vormerken, { id: Ziel }. Steht dasselbe schon da, gilt der erste Zeitpunkt. */
export function merkeErreicht(offen, g, am) {
  const neu = { id: g.id, ...Object.fromEntries(ZIEL_MERKMALE.map(k => [k, g[k] ?? null])), achieved_at: am };
  const da = offen[g.id];
  return da && ZIEL_MERKMALE.every(k => da[k] === neu[k]) ? offen : { ...offen, [g.id]: neu };
}

/**
 * Vorgemerktes nachtragen. Weg ist es, sobald der Server geantwortet hat: eingetragen, oder das
 * Ziel gibt es so nicht mehr. Stehen bleibt nur, was wieder am Netz scheitert.
 * @param sende async (Ziel) => { error }
 * @returns true, wenn der Server etwas beantwortet hat (dann Ziele neu laden)
 */
export async function erreichtNachtragen({ lies, schreib, sende }) {
  let da = false;
  for (const z of Object.values(lies())) {
    const { error } = await sende(z);
    if (error && !istAblehnung(error)) return da;
    const { [z.id]: weg, ...rest } = lies();
    // Inzwischen neu gesetzt und wieder erreicht: das bleibt vorgemerkt.
    if (weg?.achieved_at === z.achieved_at) schreib(rest);
    da = true;
  }
  return da;
}
