// „Heute" als JJJJ-MM-TT — nach der Uhr des Nutzers, nicht nach Weltzeit.
//
// `new Date().toISOString()` rechnet nach UTC um. In Deutschland ist es dort
// eine Stunde früher (im Sommer zwei): wer um 0:30 Uhr ein Training erfasste,
// bekam das Datum von gestern vorgeschlagen. Aufgefallen am 23.12.2026.

/** Ein Zeitpunkt als Kalendertag der Ortszeit, `JJJJ-MM-TT`. */
export function tagISO(d) {
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

/** Der heutige Kalendertag, `JJJJ-MM-TT`. */
export function heuteISO() { return tagISO(new Date()); }
