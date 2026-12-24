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

/**
 * Reihenfolge von Wettkämpfen, für `sort`: älter zuerst, am selben Tag der früher eingetragene.
 * Neueste zuerst: `(a, b) => aelter(b, a)`. Ohne Zeitstempel ist er hier angelegt und noch nicht am
 * Server, also der jüngste. Bis 24.12.2026 entschied nur der Tag, und bei zwei Starts am selben
 * Tag war „der letzte“ mal der eine, mal der andere. Am iPhone `aelter` in AppData.swift.
 */
export function aelter(a, b) {
  const x = [a.date || '', a.created || '~'], y = [b.date || '', b.created || '~'];
  const i = x[0] === y[0] ? 1 : 0;
  return x[i] < y[i] ? -1 : x[i] > y[i] ? 1 : 0;
}
