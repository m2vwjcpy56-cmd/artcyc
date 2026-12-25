// Entwürfe beim Erfassen — was getippt ist, übersteht Weggehen und Neuladen.
//
// Ruben am 23.12.2026: „dass es wie so eine Art Entwurf dann wiederkommt …
// direkt aufploppt, sobald man auf Erfassen geht, ohne dass eine spezielle
// Auswahl kommt … dass diese Daten quasi nicht einfach plötzlich weg sind."
//
// Ein Entwurf gehört zu genau EINEM Konto, Sportler und Ziel (Übung oder
// Block). Öffnet man gezielt etwas anderes, geht dessen eigener Entwurf auf
// oder ein leeres Formular, und dieser hier bleibt liegen. Der Vorgänger
// (`artcyc:erfassenDraft`, seit 13.06.2026) kannte nur einen Platz für alles
// und hängte Versuche an die falsche Übung und den falschen Sportler.
//
// Gespiegelt in `ErfassungsEntwurf` / `EntwurfSpeicher` (ErfassenView.swift).

const VOR = 'artcyc:entwurf:v1:';
const ALT = 'artcyc:erfassenDraft';
/** So lange geht ein Entwurf beim Erfassen von selbst auf … */
export const FRISCH = 24 * 3600;
/** … und so lange liegt er bereit, wenn man genau diese Übung öffnet. */
export const HALTBAR = 7 * 24 * 3600;
/** So viele Übungen und Blöcke können je Sportler angefangen liegen, wie am iPhone. Bei acht warf der
 *  neunte still den ältesten hinaus, und aus der Liste heraus fängt man leicht so viele an. */
const JE_SPORTLER = 30;
/** Länger fährt niemand einen Block: dann wurde die Uhr vergessen. */
export const UHR_HOECHSTENS = 600;

export const jetztSek = () => Date.now() / 1000;
const schluessel = (uid, ath) => VOR + String(uid || 'demo').toLowerCase() + ':' + (ath || 'ohne');

/** Eine nur ausgewählte Übung ist noch kein Entwurf. */
export const hatInhalt = (e) => !!e && ((e.versuche || []).length > 0
  || !!(e.notiz || '').trim() || !!(e.zeitText || '').trim()
  || (e.verstrichen || 0) > 0 || e.startZeit != null);

const gleich = (a, b) => {
  const f = (e) => JSON.stringify([e.art, e.zielId, e.datum, e.notiz || '', e.versuche || [], !!e.mitSeil, e.stufen || [],
    e.modus || 'zeit', e.zeitText || '', e.verstrichen || 0, e.startZeit ?? null, e.laufIds || [], e.laufIdsOk || []]);
  return f(a) === f(b);
};

/** So lange bleibt ein gesicherter Entwurf unsichtbar liegen, bis sein Training da ist. */
const PARKZEIT = 120;

/**
 * „Speichern“ ist getippt, die Antwort steht noch aus. So lange gilt der Entwurf nicht als angefangen:
 * Wer zurückgeht und denselben Block wieder öffnet, zählte sonst in ihm weiter, und mit der Antwort
 * wäre das weg. Er bleibt aber liegen. Geht die Seite vorher zu, ist er beim nächsten Mal wieder da.
 * Die Blockliste hört mit: Kommt nichts an, steht er dort sofort wieder. Spiegel von `sendet` (Swift).
 */
const unterwegs = new Set(), hoerer = new Set();
let sendeNr = 0;
export const sendet = (id, ja) => {
  if (ja) unterwegs.add(id); else unterwegs.delete(id);
  sendeNr++; hoerer.forEach(f => f());
};
export const beimSenden = (f) => { hoerer.add(f); return () => { hoerer.delete(f); }; };
export const sendeStand = () => sendeNr;

/** Neueste zuerst; Abgelaufenes, gerade Gesichertes und was gerade hinausgeht fällt still heraus. */
export const entwuerfe = (uid, ath, jetzt = jetztSek()) =>
  lies(uid, ath, jetzt).filter(e => !unterwegs.has(e.id) && !(e.gesichert && jetzt - e.gesichert < PARKZEIT));

function lies(uid, ath, jetzt = jetztSek()) {
  try {
    const a = JSON.parse(localStorage.getItem(schluessel(uid, ath)) || '[]');
    return (Array.isArray(a) ? a : [])
      .filter(e => e && e.id && e.zielId && hatInhalt(e) && jetzt - (e.geaendert || 0) < HALTBAR)
      .sort((x, y) => y.geaendert - x.geaendert);
  } catch { return []; }
}

// Privater Modus oder voller Speicher: dann gibt es eben keinen Entwurf —
// das Erfassen selbst muss trotzdem laufen.
function schreibe(uid, ath, liste) {
  try {
    if (liste.length) localStorage.setItem(schluessel(uid, ath), JSON.stringify(liste.slice(0, JE_SPORTLER)));
    else localStorage.removeItem(schluessel(uid, ath));
    return true;
  } catch { return false; }
}

export const entwurfFuer = (uid, ath, art, zielId) =>
  entwuerfe(uid, ath).find(e => e.art === art && e.zielId === zielId) || null;

/** Der jüngste, wenn er noch frisch ist — mit oder ohne Vorgabe der Art. */
export const neuesterEntwurf = (uid, ath, art = null, jetzt = jetztSek()) =>
  entwuerfe(uid, ath, jetzt).find(e => (!art || e.art === art) && jetzt - e.geaendert < FRISCH) || null;

/** Ablegen; ein leerer Stand räumt den Entwurf dieses Ziels weg. */
export function sichereEntwurf(uid, ath, e, jetzt = jetztSek()) {
  const alle = lies(uid, ath, jetzt);
  const da = alle.find(x => x.id === e.id);
  // Nur angesehen, nichts geändert: dann altert er weiter. Sonst ginge ein alter
  // Entwurf bei jedem Öffnen von Neuem 24 Stunden lang von selbst auf.
  if (da && gleich(da, e)) return true;
  // Je Ziel einer. Ein Block, bei dem „Speichern“ schon getippt war, bleibt daneben stehen: Ob seine
  // Läufe angekommen sind, weiß hier niemand. Sind sie es, räumt `laeufeGesichert` ihn weg.
  const getippt = (x) => (x.laufIds || []).length + (x.laufIdsOk || []).length > 0;
  const rest = alle.filter(x => x.id !== e.id && (getippt(x) || !(x.art === e.art && x.zielId === e.zielId)));
  return schreibe(uid, ath, hatInhalt(e) ? [{ ...e, geaendert: jetzt }, ...rest] : rest);
}

export const loescheEntwurf = (uid, ath, id) =>
  schreibe(uid, ath, lies(uid, ath).filter(e => e.id !== id));

/**
 * Gesichert, aber noch nicht bestätigt: der Entwurf verschwindet aus der Sicht
 * und kommt nach zwei Minuten wieder, falls das Training nirgends auftaucht.
 */
export const parkeEntwurf = (uid, ath, id, jetzt = jetztSek()) =>
  schreibe(uid, ath, lies(uid, ath, jetzt).map(e => (e.id === id ? { ...e, gesichert: jetzt } : e)));

/** Weg mit allen, deren Training inzwischen in der Liste steht. */
export function raeumeGesicherte(uid, ath, trainings) {
  const da = lies(uid, ath);
  if (!da.some(e => e.gesichert)) return;
  const ids = new Set((trainings || []).map(t => t.id));
  const rest = da.filter(e => !(e.gesichert && ids.has(e.id)));
  if (rest.length < da.length) schreibe(uid, ath, rest);
}

// ── Feedback: derselbe Gedanke für das Formular (E3).
//    `ort` ist der Sportler, für den es aufging, in einer Gruppe 'g:<Gruppe>'. `ziel` ist
//    'f:<Kennung>' beim Ändern, 'u:<Übung>' aus einer Übung heraus, sonst 'neu'.
const fbKey = (uid, ort) => schluessel(uid, ort) + ':feedback';
const liesFb = (uid, ort, jetzt = jetztSek()) => {
  try {
    const a = JSON.parse(localStorage.getItem(fbKey(uid, ort)) || '[]');
    return (Array.isArray(a) ? a : []).filter(e => e?.ziel && e.stand && jetzt - (e.geaendert || 0) < HALTBAR)
      .sort((x, y) => y.geaendert - x.geaendert);
  } catch { return []; }
};
const schreibFb = (uid, ort, liste) => {
  try {
    if (liste.length) localStorage.setItem(fbKey(uid, ort), JSON.stringify(liste.slice(0, 8)));
    else localStorage.removeItem(fbKey(uid, ort));
    return true;
  } catch { return false; }
};

/** Der Entwurf für dieses Ziel. Ohne Vorgabe der Übung geht auch ein frischer aus einer Übung auf. */
export function feedbackEntwurf(uid, ort, ziel, jetzt = jetztSek()) {
  const alle = liesFb(uid, ort, jetzt);
  return alle.find(e => e.ziel === ziel)
    || (ziel === 'neu' && alle.find(e => e.ziel.startsWith('u:') && jetzt - e.geaendert < FRISCH)) || null;
}

/** Ablegen; `stand` null räumt den Entwurf dieses Ziels weg. Unverändertes altert weiter. */
export function sichereFeedbackEntwurf(uid, ort, ziel, stand, jetzt = jetztSek()) {
  const alle = liesFb(uid, ort, jetzt), da = alle.find(e => e.ziel === ziel);
  if (stand ? JSON.stringify(da?.stand) === JSON.stringify(stand) : !da) return true;
  return schreibFb(uid, ort, [...(stand ? [{ ziel, stand, geaendert: jetzt }] : []), ...alle.filter(e => e !== da)]);
}

/** Alles eines Kontos — beim Löschen des Kontos. */
export function loescheKontoEntwuerfe(uid) {
  if (!uid) return;
  try {
    const anfang = VOR + String(uid).toLowerCase() + ':';
    for (const k of Object.keys(localStorage)) if (k.startsWith(anfang)) localStorage.removeItem(k);
  } catch { /* gesperrter Speicher */ }
}

/** Zwei Sportler wurden zusammengeführt: die Entwürfe ziehen mit um. */
export function verschiebeEntwuerfe(uid, von, nach) {
  const fb = von === nach ? [] : liesFb(uid, von).map(e => (e.stand.athlet === von ? { ...e, stand: { ...e.stand, athlet: nach } } : e));
  if (fb.length) {
    const da = liesFb(uid, nach);
    schreibFb(uid, nach, [...da, ...fb.filter(e => !da.some(d => d.ziel === e.ziel))]);
    schreibFb(uid, von, []);
  }
  const mit = lies(uid, von);
  if (!mit.length || von === nach) return;
  const da = lies(uid, nach);
  const neu = mit.filter(m => !da.some(d => d.art === m.art && d.zielId === m.zielId));
  schreibe(uid, nach, [...da, ...neu].sort((x, y) => y.geaendert - x.geaendert));
  schreibe(uid, von, []);
}

/** Statt der Übung `alt` gilt `neu`: Die angefangenen Entwürfe des Kontos hängen jetzt daran. */
export function haengeEntwuerfeUm(uid, alt, neu) {
  try {
    const anfang = VOR + String(uid || 'demo').toLowerCase() + ':';
    for (const k of Object.keys(localStorage)) {
      const text = k.startsWith(anfang) ? localStorage.getItem(k) : '';
      if (text.includes(alt)) localStorage.setItem(k, text.replaceAll(alt, neu));
    }
  } catch { /* gesperrter Speicher */ }
}

/**
 * Den alten Einzelplatz einmalig übernehmen — nur wenn sein Sportler wirklich
 * zu diesem Konto gehört. Sonst wird er gelöscht: ein fremder Entwurf darf
 * nicht im falschen Konto auftauchen.
 */
export function uebernimmAlten(uid, eigeneSportler) {
  try {
    const roh = localStorage.getItem(ALT);
    if (roh == null) return;
    localStorage.removeItem(ALT);
    const d = JSON.parse(roh);
    if (!d || !d.exerciseId || !d.athleteId || !eigeneSportler.includes(d.athleteId)) return;
    if (entwurfFuer(uid, d.athleteId, 'uebung', d.exerciseId)) return;
    sichereEntwurf(uid, d.athleteId, {
      id: neueKennung(), art: 'uebung', zielId: d.exerciseId, datum: d.date,
      versuche: d.entries || [], notiz: d.notes || '', mitSeil: !!d.withRope,
      stufen: Array.isArray(d.repCounts) ? d.repCounts : [],
    });
  } catch { /* unlesbar: dann gab es nichts zu retten */ }
}

export const neueKennung = () =>
  (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

/**
 * Die Uhr eines Entwurfs beim Wiederöffnen. Sie rechnet aus ihrem Startpunkt
 * und liefe nach dem Neuladen richtig weiter — es sei denn, sie wurde
 * vergessen: dann verfällt der laufende Teil, was vorher stand, bleibt.
 */
export function uhrAusEntwurf(e, jetzt = jetztSek()) {
  if (!e || e.startZeit == null) return { laeuft: false, startZeit: null, vergessen: false };
  const seit = jetzt - e.startZeit;
  return seit >= 0 && seit <= UHR_HOECHSTENS
    ? { laeuft: true, startZeit: e.startZeit, vergessen: false }
    : { laeuft: false, startZeit: null, vergessen: true };
}

/** Nur eine vergessene Uhr und sonst nichts: davon ist nichts zu retten. */
export const nurVergesseneUhr = (e, jetzt = jetztSek()) => uhrAusEntwurf(e, jetzt).vergessen
  && !(e.verstrichen > 0) && !(e.versuche || []).length && !(e.notiz || '').trim();

/** Steht jeder Lauf dieses Block-Entwurfs schon in der Liste? Dann kam nur das Aufräumen nicht mehr dran. */
export function laeufeGesichert(e, laeufe) {
  const ids = (e?.modus === 'geklappt' ? e.laufIdsOk : e?.laufIds) || [];
  const gebraucht = e?.modus === 'geklappt' ? (e.versuche || []).length : 1;
  return ids.length > 0 && ids.length >= gebraucht && ids.every(id => (laeufe || []).some(l => l.id === id));
}
