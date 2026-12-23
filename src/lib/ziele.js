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
