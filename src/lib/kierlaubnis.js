// KI nur mit Erlaubnis: EIN Schalter je Konto für den KI-Coach und die Zusammenfassung von
// Feedback — geprüft in docs/kierlaubnis-test.mjs.
//
// Sie liegt oben im gemeinsamen Snapshot: kiErlaubnis: { ja: true | false, am: "ISO-Zeit UTC" }.
// Das iPhone liest und schreibt dasselbe Feld. Fehlt es oder ist der Snapshot noch nicht vom
// Server da, gilt Nein: Auf dem anderen Gerät kann sie inzwischen zurückgenommen sein.

export const hatErlaubt = (snapshot) => snapshot?.kiErlaubnis?.ja === true;
export const neueAntwort = (ja, jetzt = new Date()) => ({ ja, am: jetzt.toISOString() });

/** Zwei Geräte, zwei Antworten: Die jüngere gilt. */
export const juengereAntwort = (a, b) => (!a || Date.parse(b?.am) > Date.parse(a.am) ? b : a);

// Geprüft wird unmittelbar vor dem Senden, nicht nur beim Anzeigen.
let erlaubt = false;
export const setzeKiErlaubt = (ja) => { erlaubt = ja; };
export const kiErlaubt = () => erlaubt;
