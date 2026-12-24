// KI nur mit Erlaubnis: EIN Schalter je Konto für den KI-Coach und die Zusammenfassung von
// Feedback — geprüft in docs/kierlaubnis-test.mjs.
//
// Sie liegt oben im gemeinsamen Snapshot: kiErlaubnis: { ja: true | false, am: "ISO-Zeit UTC" }.
// Das iPhone liest und schreibt dasselbe Feld. Fehlt es oder ist der Snapshot noch nicht vom
// Server da, gilt Nein: Auf dem anderen Gerät kann sie inzwischen zurückgenommen sein.

export const hatErlaubt = (snapshot) => snapshot?.kiErlaubnis?.ja === true;
const zeit = (antwort) => Date.parse(antwort?.am) || 0;
/** @param vorige die Antwort, die sie ablöst. Geht die Uhr hier nach, zählte sonst die ältere
 *  Antwort des anderen Geräts, und ein Nein wäre keins. */
export const neueAntwort = (ja, vorige = null, jetzt = new Date()) => ({ ja, am: new Date(Math.max(+jetzt, zeit(vorige) + 1)).toISOString() });

/** Zwei Geräte, zwei Antworten: Die jüngere gilt. */
export const juengereAntwort = (a, b) => (!a || zeit(b) > zeit(a) ? b : a);

/** Eine ältere App (1.3.8) schreibt mit jedem Trainingsplan ihren ganzen Snapshot von vorhin zurück,
 *  samt einer Erlaubnis, die inzwischen zurückgenommen ist. Jedes Gerät merkt sich deshalb je Konto
 *  die jüngste Antwort, die es kennt.
 *  → { merken, nachtragen }: nachtragen, wenn am Server eine ältere oder gar keine steht. */
export function antwortHalten(gemerkt, dort) {
  const merken = juengereAntwort(gemerkt, dort) || null;
  return { merken, nachtragen: zeit(merken) > zeit(dort) };
}

// Geprüft wird unmittelbar vor dem Senden, nicht nur beim Anzeigen.
let erlaubt = false;
export const setzeKiErlaubt = (ja) => { erlaubt = ja; };
export const kiErlaubt = () => erlaubt;
