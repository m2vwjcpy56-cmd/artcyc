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

// Komma oder Punkt nach der Sprache der App: Englisch und Japanisch schreiben den Punkt.
// Die Sprache setzt I18nProvider. Bewusst ohne Tausenderzeichen: Eingabefelder lesen sie nicht.
let trenner = ',';
export const setzeZahlSprache = (lang) => { trenner = lang === 'en' || lang === 'ja' ? '.' : ','; };
export const zahlTrenner = () => trenner;

/** Zahl für den Bildschirm mit fester Stellenzahl: „44,03", auf Englisch „44.03". Nie für
 *  Export, Schlüssel oder den Server; Eingaben verstehen beides. */
export const zahlText = (v, stellen = 2) => fest(v, stellen).replace('.', trenner);

/** Dieselbe Schreibweise mit so vielen Stellen, wie da sind: 47,2 oder 10. */
export const zahlKurz = (v, stellen = 2) => String(runde(Number(v), stellen)).replace('.', trenner);

/** Eine Anzahl, die durch das Mitteln halb sein kann: ganze Zahl ohne Komma, sonst eine Stelle. */
export const anzahlText = (v) => zahlKurz(v, 1);

/** Eine gleichmäßige Achse, die min bis max umfasst: Schritte von 0,5, 1, 2 oder 5 (bei großer
 *  Spanne 10, 20 …), höchstens fünf Felder. → [42, 43, 44, …] */
export function achse(min, max) {
  const schritt = [0.5, 1, 2, 5, 10, 20, 50, 100, 200].find(x => Math.ceil(max / x) - Math.floor(min / x) <= 5) || 500;
  let von = Math.floor(min / schritt), bis = Math.ceil(max / schritt);
  if (von === bis) { von = Math.max(0, von - 1); bis += 1; }
  return Array.from({ length: bis - von + 1 }, (_, i) => (von + i) * schritt);
}
