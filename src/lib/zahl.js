// Zahlen für die Anzeige — nie für Export, Speichern oder Vergleiche.

/**
 * Kaufmännisch runden: ab der Hälfte weg von der Null, 44,025 → 44,03 und 0,25 → 0,3.
 * `toFixed` allein richtet sich nach der Fließkommazahl darunter (44,02499…), und die
 * hängt davon ab, in welcher Reihenfolge summiert wurde. Das Millionstel obendrauf
 * gleicht genau dieses Rauschen aus. Gegenstück am iPhone: gleiche Regel verwenden.
 */
export function runde(v, stellen = 2) {
  const f = 10 ** stellen;
  const g = Math.round(Math.abs(v) * f + 1e-6) / f;
  return v < 0 && g ? -g : g;
}

/** Mit fester Stellenzahl: „44.03". */
export const fest = (v, stellen = 2) => runde(Number(v), stellen).toFixed(stellen);

/** Eine Anzahl, die durch das Mitteln halb sein kann: ganze Zahl ohne Komma, sonst eine Stelle. */
export function anzahlText(v) {
  const g = runde(Number(v), 1);
  return Number.isInteger(g) ? String(g) : g.toFixed(1).replace('.', ',');
}
