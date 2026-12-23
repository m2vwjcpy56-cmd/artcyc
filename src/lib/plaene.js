// Trainingspläne liegen im Snapshot (user_data_snapshots.data.trainingPlans), den
// Web und iPhone teilen. Hier steht nur die Logik — geprüft in docs/plaene-test.mjs.
//
// Gemeinsame Festlegung mit dem iPhone: vor jedem Schreiben FRISCH lesen, darin nur
// die selbst geänderten Pläne nach id ersetzen, alles andere so lassen, wie der
// Server es hat. Bis 23.12.2026 schickte ein offener Tab den ganzen Stand vom
// Morgen zurück und nahm dem iPhone Pläne, Durchgänge und Abhak-Zähler wieder weg.

/** Änderungen { id: Objekt | null } auf eine Liste legen: ersetzen, anhängen, streichen. */
export function einarbeiten(liste, aenderungen) {
  const rest = new Map(Object.entries(aenderungen || {}));
  const neu = [];
  for (const x of liste || []) {
    if (!rest.has(x.id)) { neu.push(x); continue; }
    if (rest.get(x.id)) neu.push(rest.get(x.id));
    rest.delete(x.id);
  }
  return [...neu, ...[...rest.values()].filter(Boolean)];
}

/** Was hat sich zwischen zwei Listen geändert? Ergebnis passt in einarbeiten(). */
export function aenderungen(alt, neu) {
  const war = new Map((alt || []).map(x => [x.id, JSON.stringify(x)]));
  const aus = {};
  for (const x of neu || []) {
    if (war.get(x.id) !== JSON.stringify(x)) aus[x.id] = x;
    war.delete(x.id);
  }
  for (const id of war.keys()) aus[id] = null;
  return aus;
}

// Ein Plan gehört dem Konto, nicht dem Sportler. Für den eigenen Sportler stehen
// Markierungen („Tag|Übung|Seil“) und Durchgänge dort, wo das iPhone sie sucht. Für
// betreute hängt die Kennung am Schlüssel, und ihre Durchgänge liegen in „runsBetreut“:
// das iPhone trennt nicht nach Sportler und zöge sie sonst allen ab.
export const markeFuer = (tag, topf, betreut) => tag + '|' + topf + (betreut ? '|' + betreut : '');
export const istMarkeVon = (key, tag, betreut) => key.startsWith(tag + '|')
  && (betreut ? key.endsWith('|' + betreut) : key.split('|').length < 4);

// Vorgemerkt: { plaene: { id: Plan | null }, felder: { name: Wert }, anlegen: true }
export const istLeer = (offen) => !offen || (!offen.anlegen
  && !Object.keys(offen.plaene || {}).length && !Object.keys(offen.felder || {}).length);

export const vormerken = (offen, neu) => ({
  ...offen, ...neu,
  plaene: { ...offen?.plaene, ...neu.plaene },
  felder: { ...offen?.felder, ...neu.felder },
});

/** Vorgemerktes auf einen Stand legen. */
export const anwenden = (stand, offen) => ({
  ...stand, ...offen?.felder,
  ...(Object.keys(offen?.plaene || {}).length ? { trainingPlans: einarbeiten(stand?.trainingPlans, offen.plaene) } : {}),
});

/** Angekommenes streichen. Was seither neu geändert wurde, bleibt vorgemerkt. */
export function erledigt(offen, gesendet) {
  const ohne = (jetzt, weg) => Object.fromEntries(Object.entries(jetzt || {})
    .filter(([k, v]) => !(k in (weg || {})) || JSON.stringify(v) !== JSON.stringify(weg[k])));
  return { plaene: ohne(offen.plaene, gesendet.plaene), felder: ohne(offen.felder, gesendet.felder) };
}

/**
 * Einmal abgleichen: lesen, Eigenes einsetzen, schreiben.
 *
 * @param lies    () => Vorgemerktes     aktueller Stand
 * @param schreib (Vorgemerktes) => void
 * @param hole    async () => { data: Zeile | null, error }
 * @param aendere async (Stand) => { error }   vorhandene Zeile ändern
 * @param lege    async (Stand) => { error }   neue Zeile; darf keine vorhandene ersetzen
 * @param grund   () => Stand            für den Fall, dass es noch keine Zeile gibt
 * @returns { stand } nach dem Abgleich (null: es gibt keine Zeile) oder { error }
 */
export async function abgleichen({ lies, schreib, hole, aendere, lege, grund }) {
  const offen = lies();
  const { data: zeile, error } = await hole();
  if (error) return { error };   // nicht gelesen → nicht schreiben, es bleibt vorgemerkt
  if (istLeer(offen)) return { stand: zeile ? zeile.data || {} : null };
  const stand = anwenden(zeile ? zeile.data || {} : grund(), offen);
  if (zeile && istLeer({ ...offen, anlegen: false })) {
    schreib(erledigt(lies(), offen));   // die Zeile gibt es schon: der Server gewinnt
    return { stand };
  }
  const { error: nein } = await (zeile ? aendere(stand) : lege(stand));
  if (nein) return { error: nein };
  schreib(erledigt(lies(), offen));
  return { stand };
}
