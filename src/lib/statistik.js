// Der Statistiken-Tab: Zeitraum, die Liste „Wertungen“ und die Reihenfolge der Übungen (Bauvorlage 11).
// Reine Rechnung ohne React, geprüft in docs/statistik-test.mjs.

export const ZEITRAEUME = ['m6', 'm12', 'ytd', 'all'];
const WERTUNGEN = ['alle', 'wettkampf', 'training'];

const alsTag = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');

/** Derselbe Tag `n` Monate weiter. Gibt es ihn dort nicht, der letzte des Monats: 31.08. minus 6 ist der 28.02. */
export function monateWeiter(heute, n) {
  const [j, m, t] = heute.split('-').map(Number);
  return alsTag(new Date(j, m - 1 + n, Math.min(t, new Date(j, m + n, 0).getDate()), 12));
}

/** Der erste Tag des Zeitraums, null bei „Alle“. `heute`: JJJJ-MM-TT. */
export function zeitraumAb(zeit, heute) {
  if (zeit === 'all') return null;
  if (zeit === 'ytd') return heute.slice(0, 4) + '-01-01';
  return monateWeiter(heute, zeit === 'm12' ? -12 : -6);
}
/** Ohne Datum gehört ein Eintrag nur zu „Alle“. */
export const liegtDrin = (date, ab) => !ab || (date || '') >= ab;

/** Zeitraum und Auswahl aus dem Abfrageteil der Adresse. Was dort nicht hingehört, gilt nicht. */
export function wahlAusAbfrage(abfrage) {
  const q = new URLSearchParams(abfrage || ''), zeit = q.get('zeitraum'), auswahl = q.get('auswahl');
  return { zeit: ZEITRAEUME.includes(zeit) ? zeit : 'm6', auswahl: WERTUNGEN.includes(auswahl) ? auswahl : 'alle' };
}
export const abfrageAusWahl = ({ zeit, auswahl }) => 'zeitraum=' + zeit + '&auswahl=' + auswahl;

/**
 * Die Wertungen im Zeitraum, neueste zuerst und nur mit Ergebnis. Beide Listen kommen schon neueste
 * zuerst, `aelter` ordnet sie ineinander. → `[{ …eintrag, training }]`
 */
export function wertungsListe({ wettkaempfe, programme, auswahl = 'alle', ab = null }, aelter) {
  const nimm = (liste, training) => liste.filter(x => x.wert != null && liegtDrin(x.date, ab)).map(x => ({ ...x, training }));
  const wk = auswahl === 'training' ? [] : nimm(wettkaempfe, false), pr = auswahl === 'wettkampf' ? [] : nimm(programme, true);
  return wk.length && pr.length ? [...wk, ...pr].sort((a, b) => aelter(b.c, a.c)) : [...wk, ...pr];
}

/**
 * Die Übungen in der gewählten Reihenfolge. `zeilen`: `[{ name, abzug, quote, versuche, nurFeedback }]`,
 * `abzug` und `quote` null, wenn es keine gibt.
 *
 * 'abzug': der höchste zuerst. 'training': die höchste Quote zuerst, bei gleicher die mit mehr Versuchen,
 * dann der Name. Übungen ohne den Wert stehen dahinter, Übungen nur mit Feedback immer ganz unten.
 */
export function ordneUebungen(zeilen, nach) {
  const name = (a, b) => (a.name || '').localeCompare(b.name || '', 'de');
  const wie = {
    name,
    training: (a, b) => (b.quote ?? -1) - (a.quote ?? -1) || b.versuche - a.versuche || name(a, b),
    abzug: (a, b) => (b.abzug ?? -1) - (a.abzug ?? -1),
  }[nach];
  return [...zeilen].sort((a, b) => Number(!!a.nurFeedback) - Number(!!b.nurFeedback) || wie(a, b));
}
