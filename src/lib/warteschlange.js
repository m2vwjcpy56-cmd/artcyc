// Warteschlange für alles, was der Server noch nicht angenommen hat.
//
// Liegt im Browser-Speicher als Liste von { entity, action, row }. Hier steht nur
// die Logik, ohne React und ohne Supabase — geprüft in docs/warteschlange-test.mjs.
//
// Regel für jede Änderung hier: Zwischen zwei Anfragen vergeht Zeit, in der Neues
// dazukommt. Deshalb die Liste IMMER frisch lesen und nie einen gemerkten Stand
// zurückschreiben (bis 23.12.2026 gingen genau so Einträge verloren).

export const schluessel = (op) => op.entity + ':' + (op.row && op.row.id);

/** Neue Vorgänge anhängen. Je Zeile zählt nur der letzte Stand. */
export function einreihen(liste, neue) {
  const m = new Map(liste.map(o => [schluessel(o), o]));
  for (const op of neue) m.set(schluessel(op), op);
  return [...m.values()];
}

/**
 * Schickt die Liste der Reihe nach, ältestes zuerst.
 *
 * @param lies   () => Liste            aktueller Stand
 * @param schreib (Liste) => void
 * @param sende  async (op) => Fehler | null
 * @param darf   () => boolean          false bricht ab (Konto gewechselt)
 * @returns Anzahl der angekommenen Vorgänge
 */
export async function abarbeiten({ lies, schreib, sende, darf = () => true }) {
  const versucht = new Set();
  let angekommen = 0;
  for (;;) {
    const op = darf() && lies().find(o => !versucht.has(JSON.stringify(o)));
    if (!op) return angekommen;
    const stand = JSON.stringify(op);
    versucht.add(stand);
    let fehler = null;
    try { fehler = await sende(op); } catch (e) { fehler = e; }
    if (fehler) {
      console.warn('Warteschlange:', fehler.message || fehler);
      // Mit Code hat der Server DIESE Zeile abgelehnt: sie bleibt stehen, der
      // Rest geht weiter. Ohne Code kam gar nichts an: später noch einmal.
      if (fehler.code) continue;
      return angekommen;
    }
    // Nur genau das Gesendete streichen. Wurde die Zeile inzwischen geändert,
    // steht der neue Stand in der Liste und geht als Nächstes raus.
    schreib(lies().filter(o => JSON.stringify(o) !== stand));
    angekommen++;
  }
}

const ZEITGRENZE_MS = 60000;
/** Schwacher Empfang lässt Anfragen sonst minutenlang hängen. */
export const mitZeitgrenze = (anfrage, ms = ZEITGRENZE_MS) => {
  let uhr;
  const zuLang = new Promise(r => { uhr = setTimeout(() => r({ error: { message: 'Zeit abgelaufen' } }), ms); });
  return Promise.race([anfrage, zuLang]).finally(() => clearTimeout(uhr));
};

let laeuft = false;
/** Immer nur ein Durchgang, auch über zwei offene Fenster. Besetzt → 0. */
export async function allein(tun) {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request('artcyc:warteschlange', { ifAvailable: true }, frei => (frei ? tun() : 0));
  }
  if (laeuft) return 0;
  laeuft = true;
  try { return await tun(); } finally { laeuft = false; }
}

/** Serverstand plus alles, was noch wartet. Ohne das verschwände ein wartender
 *  Eintrag beim nächsten Neuladen aus der Liste, bis er nachgesendet ist. */
export function einblenden(liste, ops, entity) {
  const m = new Map((liste || []).map(x => [x.id, x]));
  for (const o of ops) {
    if (o.entity !== entity || !o.row) continue;
    if (o.action === 'delete') m.delete(o.row.id);
    else m.set(o.row.id, { ...m.get(o.row.id), ...o.row });
  }
  return [...m.values()];
}
