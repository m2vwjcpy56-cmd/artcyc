// Trainingspläne liegen im Snapshot (user_data_snapshots.data.trainingPlans), den
// Web und iPhone teilen. Hier steht nur die Logik — geprüft in docs/plaene-test.mjs.
//
// Gemeinsame Festlegung mit dem iPhone: vor jedem Schreiben FRISCH lesen und nur die
// EIGENE Änderung darauflegen, auch innerhalb eines Plans (planAbgleich). Bis
// 23.12.2026 schickte ein offener Tab den Stand vom Morgen zurück und nahm dem
// iPhone Pläne, Durchgänge und Abhak-Zähler wieder weg.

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

const istObjekt = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// Die Datenbank gibt Schlüssel in eigener Reihenfolge zurück.
const ordne = (x) => (Array.isArray(x) ? x.map(ordne)
  : istObjekt(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ordne(x[k])])) : x);
const gleich = (a, b) => JSON.stringify(ordne(a ?? null)) === JSON.stringify(ordne(b ?? null));
const leerWie = (x) => (Array.isArray(x) ? [] : istObjekt(x) ? {} : undefined);
const mitId = (liste, x) => (x?.id != null && Array.isArray(liste) ? liste.find(y => y?.id === x.id) : undefined);

/**
 * Legt die Änderung `basis` → `neu` auf den Stand `alt`: Objekte je Feld, Listen je id,
 * Listen ohne Kennungen als Ganzes. Beide Seiten am selben Wert: der hiesige gilt.
 * Spiegel von planAbgleich in AppData.swift.
 */
export function planAbgleich(neu, alt, basis) {
  if (gleich(neu, basis)) return alt;
  if (neu === undefined) {
    // Hier ganz geleert, etwa der einzige Haken zurückgenommen: was dort dazukam, bleibt.
    const leer = leerWie(basis), rest = leer && planAbgleich(leer, alt, basis);
    return gleich(rest, leer) ? undefined : rest;
  }
  const dort = alt ?? leerWie(neu);
  if (istObjekt(neu) && istObjekt(dort)) {
    return Object.fromEntries([...new Set([...Object.keys(dort), ...Object.keys(neu)])]
      .map(k => [k, planAbgleich(neu[k], dort[k], basis?.[k])]).filter(([, v]) => v !== undefined));
  }
  if (Array.isArray(neu) && Array.isArray(dort)) {
    return [
      ...dort.flatMap(x => {
        const hier = mitId(neu, x), war = mitId(basis, x);
        if (hier) return [planAbgleich(hier, x, war)];
        return war || x?.id == null ? [] : [x];
      }),
      // Dort gelöscht und hier nicht angefasst: bleibt weg.
      ...neu.filter(x => !mitId(dort, x) && !(mitId(basis, x) && gleich(x, mitId(basis, x)))),
    ];
  }
  return neu;
}

// Ein Plan gehört dem Konto, nicht dem Sportler. Für den eigenen Sportler stehen
// Markierungen („Tag|Übung|Seil“) und Durchgänge dort, wo das iPhone sie sucht. Für
// betreute hängt die Kennung am Schlüssel, und ihre Durchgänge liegen in „runsBetreut“:
// das iPhone trennt nicht nach Sportler und zöge sie sonst allen ab.
export const markeFuer = (tag, topf, betreut) => tag + '|' + topf + (betreut ? '|' + betreut : '');
export const istMarkeVon = (key, tag, betreut) => key.startsWith(tag + '|')
  && (betreut ? key.endsWith('|' + betreut) : key.split('|').length < 4);

/**
 * Protokoll unter dem Plan: die vergangenen Tage mit Trainings, die über einen Plan erfasst
 * wurden. Was aus einem gefahrenen Block stammt, gehört dem Block und zählt nicht mit.
 *
 * @param marken    plan.logged: „Tag|Übung|0 oder 1 (Seil)“, bei betreuten Sportlern „|Sportler“ dahinter
 * @param aufloesen (Übungskennung) => die Übung DIESES Sportlers mit derselben Nummer. Marke und
 *                  Training können auf verschiedene zeigen; gespeichert bleibt beides, wie es ist.
 */
export function protokollTage({ marken, sessions, heute, betreut = null, aufloesen = (id) => id }) {
  const kennt = new Map();   // je Übung einmal auflösen, nicht je Training
  const seine = (id) => { if (!kennt.has(id)) kennt.set(id, aufloesen(id) || id); return kennt.get(id); };
  const topf = (tag, uebung, seil) => [tag, seine(uebung), seil].join('|');
  const passt = new Map();
  // Am iPhone erfasste Tage betreuter Sportler tragen keine Kennung. Gibt es beide, gilt seine.
  for (const mit of [false, true]) {
    for (const [k, marke] of Object.entries(marken || {})) {
      const [tag, uebung, seil, wer] = k.split('|');
      if (mit ? betreut && wer === betreut : !wer) passt.set(topf(tag, uebung, seil), marke);
    }
  }
  const tage = new Map();
  for (const s of passt.size ? sessions || [] : []) {
    const entries = s.entries || [];
    const marke = s.date !== heute && !s.blockRunId && entries.length && passt.get(topf(s.date, s.exerciseId, s.withRope ? 1 : 0));
    if (!marke) continue;
    const succ = entries.filter(e => e === 'success').length;
    const tag = tage.get(s.date) || { date: s.date, total: 0, succ: 0, items: [], sessionIds: [] };
    tag.total += entries.length; tag.succ += succ; tag.sessionIds.push(s.id);
    tag.items.push({ exerciseId: s.exerciseId, total: entries.length, succ, fail: entries.length - succ, repCount: marke.repCount });
    tage.set(s.date, tag);
  }
  return [...tage.values()].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

// Eine Trefferquote gilt nur für EINE Übung. Über mehrere hinweg steht im Plan die Zahl der Versuche.
export const nurEineUebung = (ids) => new Set(ids).size === 1;

/** Die Übungen eines abgeschlossenen Durchgangs: deren Zähler seit dem Durchgang davor gestiegen ist. */
export const uebungenIm = (lauf, davor) => Object.entries(lauf.baseline || {})
  .filter(([k, n]) => k.startsWith('ex|') && Number(n) > Number(davor?.baseline?.[k] || 0)).map(([k]) => k.split('|')[1]);

/** Trainings sind von einem Sportler zum anderen umgezogen: Marken, Haken und
 *  Durchgänge im Plan ziehen mit. Hat `nach` schon einen Haken-Stand, gilt der.
 *  @param eigen `nach` ist der eigene Sportler des Kontos */
export function umhaengen(plan, von, nach, eigen) {
  const um = (o) => {
    const alle = Object.entries(o || {}), seine = alle.filter(([k]) => k.endsWith('|' + von));
    return seine.length ? { ...Object.fromEntries(seine.map(([k, v]) => [k.slice(0, -von.length - 1) + (eigen ? '' : '|' + nach), v])),
      ...Object.fromEntries(alle.filter(x => !seine.includes(x))) } : o;
  };
  const seine = (plan.runsBetreut || []).filter(r => r.athleteId === von).map(r => ({ ...r, athleteId: nach }));
  const neu = { ...plan, logged: um(plan.logged), items: plan.items?.map(it => ({ ...it, doneCounts: um(it.doneCounts) })) };
  if (!seine.length) return neu;
  const andere = plan.runsBetreut.filter(r => r.athleteId !== von);
  return eigen ? { ...neu, runs: [...(plan.runs || []), ...seine], runsBetreut: andere } : { ...neu, runsBetreut: [...andere, ...seine] };
}

// Vorgemerkt: { plaene: { id: Plan | null }, felder: { name: Wert }, anlegen: true }
//   basis:    { id: Plan | null } Stand, auf dem die Änderung aufsetzt; null = hier neu.
//             Fehlt er (ältere Fassung), ersetzt der Plan den am Server.
//   gesendet: { id: Plan } zuletzt abgeschickt, Antwort steht aus
export const istLeer = (offen) => !offen || (!offen.anlegen
  && !Object.keys(offen.plaene || {}).length && !Object.keys(offen.felder || {}).length);

/** @param vorher Pläne, bevor hier geändert wurde */
export function vormerken(offen, { vorher, ...neu }) {
  const plaene = { ...offen?.plaene }, basis = { ...offen?.basis };
  for (const [id, plan] of Object.entries(neu.plaene || {})) {
    const war = mitId(vorher, { id }) ?? null;
    if (plan && plaene[id]) { plaene[id] = planAbgleich(plan, plaene[id], war); continue; }
    if (vorher && plan && !(id in plaene)) basis[id] = war; else delete basis[id];
    plaene[id] = plan;
  }
  return { ...offen, ...neu, plaene, basis, felder: { ...offen?.felder, ...neu.felder } };
}

/** Vorgemerktes auf einen Stand legen. */
export function anwenden(stand, offen) {
  const plaene = Object.entries(offen?.plaene || {}).map(([id, plan]) => {
    const dort = mitId(stand?.trainingPlans, { id });
    if (!plan || !dort) return [id, plan];
    // Das letzte Schreiben kam doch an, nur die Antwort nicht.
    if (offen.gesendet?.[id] && gleich(dort, offen.gesendet[id])) return [id, planAbgleich(plan, dort, dort)];
    return [id, id in (offen.basis || {}) ? planAbgleich(plan, dort, offen.basis[id]) : plan];
  });
  return { ...stand, ...offen?.felder,
    ...(plaene.length ? { trainingPlans: einarbeiten(stand?.trainingPlans, Object.fromEntries(plaene)) } : {}) };
}

/** Angekommenes streichen. Was seither neu geändert wurde, bleibt vorgemerkt und
 *  setzt jetzt auf dem Gesendeten auf. */
export function erledigt(offen, gesendet) {
  const ohne = (jetzt, weg) => Object.fromEntries(Object.entries(jetzt || {})
    .filter(([k, v]) => !(k in (weg || {})) || JSON.stringify(v) !== JSON.stringify(weg[k])));
  const plaene = ohne(offen.plaene, gesendet.plaene), basis = {};
  for (const id of Object.keys(plaene)) {
    if (id in (gesendet.plaene || {})) basis[id] = gesendet.plaene[id];
    else if (id in (offen.basis || {})) basis[id] = offen.basis[id];
  }
  return { plaene, felder: ohne(offen.felder, gesendet.felder), ...(Object.keys(basis).length ? { basis } : {}) };
}

/**
 * Abgleichen: lesen, Eigenes daraufsetzen, schreiben. Geschrieben wird nur, wenn dort noch
 * steht, was gelesen wurde; sonst war ein anderes Gerät schneller, und es geht von vorn los.
 * Bis 24.12.2026 verschwand, was genau dazwischen geschrieben worden war. Nach fünf Runden
 * wartet die Änderung weiter.
 *
 * @param lies    () => Vorgemerktes     aktueller Stand
 * @param schreib (Vorgemerktes) => void
 * @param hole    async () => { data: { data, updated_at } | null, error }
 * @param zeige   (Stand) => void        vor dem Schreiben: der gemeinsame Stand
 * @param aendere async (Stand, updated_at) => { error, belegt }   die Zeile ändern, die noch
 *                diese Zeit trägt; belegt: es gibt sie so nicht mehr
 * @param lege    async (Stand) => { error }   neue Zeile; darf keine vorhandene ersetzen (23505)
 * @param grund   () => Stand            für den Fall, dass es noch keine Zeile gibt
 * @returns { stand } nach dem Abgleich (null: es gibt keine Zeile) oder { error }
 */
export async function abgleichen(wege, runden = 5) {
  let r;
  do { r = await eineRunde(wege); } while (r.belegt && --runden > 0);
  return r;
}
async function eineRunde({ lies, schreib, hole, zeige = () => {}, aendere, lege, grund }) {
  const { data: zeile, error } = await hole();
  if (error) return { error };   // nicht gelesen → nicht schreiben, es bleibt vorgemerkt
  const offen = lies();          // erst jetzt: beim Lesen kann getippt worden sein
  if (istLeer(offen)) return { stand: zeile ? zeile.data || {} : null };
  const stand = anwenden(zeile ? zeile.data || {} : grund(), offen);
  if (zeile && istLeer({ ...offen, anlegen: false })) {
    schreib(erledigt(offen, offen));   // die Zeile gibt es schon: der Server gewinnt
    return { stand };
  }
  // Ab hier setzt weiteres Tippen auf dem gemeinsamen Stand auf. Er ist deshalb das
  // Vorgemerkte und wird vor dem Senden angezeigt.
  const geaendert = Object.keys(offen.plaene || {}).filter(id => offen.plaene[id]);
  const aus = (s) => Object.fromEntries(geaendert.map(id => [id, mitId(s?.trainingPlans, { id }) ?? null]));
  const unterwegs = { ...offen, plaene: { ...offen.plaene, ...aus(stand) },
    basis: { ...offen.basis, ...aus(zeile?.data) }, gesendet: aus(stand) };
  schreib(unterwegs);
  zeige(stand);
  const { error: nein, belegt } = await (zeile ? aendere(stand, zeile.updated_at ?? null) : lege(stand));
  if (belegt || nein?.code === '23505') return { belegt: true, error: nein || { message: 'ein anderes Gerät war schneller' } };
  if (nein) return { error: nein };
  schreib(erledigt(lies(), unterwegs));
  return { stand };
}
