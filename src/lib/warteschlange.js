// Warteschlange für alles, was an den Server geht.
//
// Liegt im Browser-Speicher als Liste von { entity, action, row }. Hier steht nur
// die Logik, ohne React und ohne Supabase — geprüft in docs/warteschlange-test.mjs.
//
// JEDE Änderung wird erst vorgemerkt und dann gesendet, auch mit gutem Netz: bis
// 23.12.2026 stand ein Training erst nach dem Scheitern in der Liste, wer davor
// das Fenster schloss, verlor es.
//
// Regel für jede Änderung hier: Zwischen zwei Anfragen vergeht Zeit, in der Neues
// dazukommt. Deshalb die Liste IMMER frisch lesen und nie einen gemerkten Stand
// zurückschreiben (bis 23.12.2026 gingen genau so Einträge verloren).
//
// action: 'upsert' = ganze Zeile (neu angelegt; ältere Fassungen auch beim Ändern),
//         'update' = nur die geänderten Felder, 'delete' = löschen.
// basis: nur bei den Blöcken eines Programms — wie sie vorher waren, bei einem neuen: wie
//        angelegt. Kam es an und nur die Antwort nicht, bleibt so, was das iPhone anhängt.
//        Ebenso bei den Versuchen eines Trainings: { entries, rep_counts }.
// gesendet: nur bei Versuchen, während sie unterwegs sind — { von, als, davor }: was von hier
//        kam, was daraus geschrieben wurde und was vorher dort stand. Versuche haben keine
//        Kennung; ging nur die Antwort verloren, zählten sie sonst beim nächsten Mal doppelt.
// bogen: nur bei geänderten Abzügen — die ganze Wertung, siehe alsPaar.
// abgelehnt: { code, message } — der Server nimmt die Zeile nicht an.
// info: { date, name, athlete_id } — nur für die Anzeige.

import { planAbgleich } from './plaene.js';
import { alsPaar } from './bogenkopie.js';

export const schluessel = (op) => op.entity + ':' + (op.row && op.row.id);

// Worauf andere verweisen, geht zuerst: ein Wettkampf braucht sein Programm.
const RANG = { exercise: 0, program: 1, session: 2, competition: 3, feedback: 4 };
const rang = (op) => RANG[op.entity] ?? 9;

/** Versuche von hier (`neu`) auf die von dort: Umgestelltes und Gestrichenes gilt, Angehängtes
 *  beider Seiten bleibt. `basis` = Stand, von dem aus hier geändert wurde. */
export const versucheZusammen = (neu, dort, basis) => [
  ...neu.slice(0, Math.min(dort.length, basis.length)).map((v, i) => (v === basis[i] ? dort[i] : v)),
  ...dort.slice(basis.length), ...neu.slice(basis.length)];

/** Grundlage der Versuche eines Trainings, nicht die der Blöcke (eine Liste). */
export const istVersuche = (basis) => Array.isArray(basis?.entries);
export const versucheVon = (z) => ({ entries: z?.entries || [], rep_counts: z?.rep_counts || null });
/** Die taktischen Stufen zu geänderten Versuchen: gleich viele, nur bei „geklappt“. null, wenn
 *  keine übrig ist. Sonst erbte der nächste Versuch auf dem Platz die Stufe. */
export const stufenZu = (entries, stufen) => {
  const neu = (entries || []).map((e, i) => (e === 'success' ? Number(stufen?.[i] || 0) : 0));
  return neu.some(Boolean) ? neu : null;
};
// Versuch und seine taktische Aufwertung gehören zusammen.
const paare = (z) => (z.entries || []).map((e, i) => e + '|' + Number(z.rep_counts?.[i] || 0));
const beginntMit = (lang, kurz) => kurz.every((v, i) => lang[i] === v);
/** Der Stand, von dem aus hier geändert wurde. Steht das zuletzt Gesendete schon dort, ist es
 *  das; ein neues Training kann dort noch auf einem früheren Stand sein. */
export const grundlage = (da, { action, basis, gesendet }) => {
  if (!istVersuche(basis) || !da?.entries) return basis;
  const dort = paare(da);
  if (gesendet && beginntMit(dort, paare(gesendet.als)) && dort.join() !== paare(gesendet.davor).join()) return gesendet.von;
  return action === 'upsert' && beginntMit(paare(basis), dort) ? versucheVon(da) : basis;
};
const versuche = (da, op) => {
  const basis = grundlage(da, op), mit = { rep_counts: op.basis.rep_counts };
  const alle = versucheZusammen(paare({ ...mit, ...op.row }), paare({ ...mit, ...da }), paare(basis)).map(v => v.split('|'));
  return { entries: alle.map(v => v[0]), rep_counts: alle.some(v => Number(v[1])) ? alle.map(v => Number(v[1])) : null };
};

/** Eine Änderung auf eine Zeile legen. Blöcke je Kennung, Versuche je Platz: als ganze Liste
 *  nähmen sie weg, was das iPhone inzwischen angelegt hat. */
export const aufsetzen = (da, { action, row, basis, bogen, gesendet }) => ({ ...da, ...alsPaar(da, { row, bogen }),
  ...(basis && da?.blocks ? { blocks: planAbgleich(row.blocks, da.blocks, basis) } : {}),
  ...(istVersuche(basis) && da?.entries && row.entries ? versuche(da, { action, row, basis, gesendet }) : {}) });

export const gleicherWert = (a, b) => JSON.stringify(a === '' ? null : a ?? null) === JSON.stringify(b === '' ? null : b ?? null);
/** Ein Training war im Fenster offen, die Liste kann inzwischen neuer sein: nur was dort
 *  geändert wurde, gilt. `vorher` = das Training beim Öffnen. */
export const nurGeaendertes = (jetzt, vorher, neu) => {
  // Versuch und Stufe als Paar, sonst rutschten die Stufen auf die Versuche der anderen Seite.
  const p = (x) => paare({ entries: x.entries, rep_counts: x.repCounts });
  const alle = versucheZusammen(p(neu), p(jetzt), p(vorher)).map(v => v.split('|'));
  const stufen = alle.map(v => Number(v[1]));
  return { ...jetzt,
    ...Object.fromEntries(Object.entries(neu).filter(([k, v]) => !gleicherWert(v, vorher[k]))),
    entries: alle.map(v => v[0]),
    ...(stufen.some(Boolean) ? { repCounts: stufen }
      : (jetzt.repCounts || []).some(Boolean) ? { repCounts: null } : 'repCounts' in jetzt ? { repCounts: jetzt.repCounts } : {}) };
};

// Zwei Block-Änderungen nacheinander: es gilt die erste Grundlage. Was die zweite
// zurücknimmt, kommt aber dazu — es könnte schon am Server stehen und nur die Antwort
// verloren sein.
const ersteBasis = (wartet, op) => (op.entity === 'session'
  // Neu angelegt oder noch ohne Versuche: der Stand vor der ersten Änderung daran.
  ? wartet.basis || (wartet.action === 'upsert' || !wartet.row.entries ? op.basis : undefined)
  : !wartet.row.blocks ? op.basis
  : wartet.basis && op.basis ? planAbgleich(op.basis, wartet.basis, op.row.blocks) : wartet.basis);

/** Neue Vorgänge anhängen. Je Zeile zählt nur der letzte Stand. */
export function einreihen(liste, neue) {
  const m = new Map(liste.map(o => [schluessel(o), o]));
  for (const op of neue) {
    const wartet = m.get(schluessel(op));
    // Dasselbe neue Training noch einmal ganz: die Grundlage bleibt die erste.
    if (op.action === 'upsert' && istVersuche(wartet?.basis)) m.set(schluessel(op), { ...op, basis: wartet.basis, gesendet: wartet.gesendet });
    else m.set(schluessel(op), op.action === 'update' && wartet && wartet.action !== 'delete'
      ? { ...op, action: wartet.action, row: aufsetzen(wartet.row, op), basis: ersteBasis(wartet, op), bogen: op.bogen || wartet.bogen, gesendet: wartet.gesendet } : op);
  }
  return [...m.values()].sort((a, b) => rang(a) - rang(b));
}

const istUuid = (v) => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const neueKennung = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16)));

/**
 * Was hat sich zwischen zwei Ständen derselben Ansicht geändert?
 *
 * @param zeile  Eintrag → Datenbank-Zeile
 * @param ohne   Felder, die beim Ändern nicht verglichen werden
 * @param info   Eintrag → { date, name, athlete_id } für die Anzeige
 */
export function unterschied(alt, neu, entity, zeile, { ohne = [], info = () => undefined } = {}) {
  const war = new Map((alt || []).filter(x => x && x.id).map(x => [x.id, x]));
  const ops = [];
  for (const x of neu || []) {
    if (!x) continue;
    const jetzt = zeile(x);
    const davor = war.get(x.id);
    if (!davor) {
      // Import-Kennungen wie „imp_…“ nimmt die Datenbank nicht (Spalte ist uuid).
      ops.push({ entity, action: 'upsert', row: { ...jetzt, id: istUuid(x.id) ? x.id : neueKennung() } });
      continue;
    }
    war.delete(x.id);
    const vorher = zeile(davor);
    const anders = Object.keys(jetzt).filter(k => !ohne.includes(k)
      && JSON.stringify(jetzt[k] ?? null) !== JSON.stringify(vorher[k] ?? null));
    if (anders.length) {
      ops.push({ entity, action: 'update', info: info(x),
        row: { id: x.id, ...Object.fromEntries(anders.map(k => [k, jetzt[k] ?? null])) } });
    }
  }
  // Wer ALLES wegräumt, will nichts löschen, sondern hat einen veralteten Stand.
  if (war.size > 1 && !(neu || []).length) {
    console.warn('Abgleich wollte alle', war.size, 'Zeilen löschen — abgelehnt:', entity);
    return ops;
  }
  for (const x of war.values()) ops.push({ entity, action: 'delete', info: info(x), row: { id: x.id } });
  return ops;
}

/** Hat der Server DIESE Zeile abgelehnt? Ohne Code kam gar nichts an; Überlastung
 *  und abgelaufene Anmeldung gehen von selbst vorbei. */
export const istAblehnung = (f) => !!(f && f.code) && !/^(08|40|53|57|58|XX|PGRST0|PGRST3)/.test(String(f.code));

// Was zusammen in eine Anfrage darf: gleiche Art und gleiche Felder. Blöcke und Bögen einzeln.
const art = (o) => o.entity + ':' + o.action + ':' + (o.basis || o.bogen ? JSON.stringify(o.row)
  : o.action === 'upsert' ? Object.keys(o.row).sort().join() : o.action === 'update' ? JSON.stringify({ ...o.row, id: 0 }) : '');
const PAKET = 100;
// Der Vorgang ohne das, was erst beim Senden der Versuche dazukommt (vermerke).
const stand = ({ gesendet, ...o }) => JSON.stringify(istVersuche(o.basis) ? { ...o, basis: 0 } : o);
/** Kurz vor dem Schreiben: festhalten, was gleich dort steht. */
export const vermerke = (liste, op, vermerk) => liste.map(o => (schluessel(o) === schluessel(op) ? { ...o, ...vermerk } : o));
const PAKET_ZEICHEN = 60000;   // mehr geht bei einem Balken Empfang nicht durch

/**
 * Schickt die Liste in Paketen, ältestes zuerst.
 *
 * @param lies   () => Liste            aktueller Stand
 * @param schreib (Liste) => void
 * @param sende  async (Vorgänge) => Fehler | null
 * @param darf   () => boolean          false bricht ab (Konto gewechselt)
 * @param auchAbgelehnte  schon einmal Abgelehntes noch einmal versuchen
 * @returns Anzahl der angekommenen Vorgänge
 */
export async function abarbeiten({ lies, schreib, sende, darf = () => true, auchAbgelehnte = true }) {
  const versucht = new Set();
  let angekommen = 0;
  let groesse = PAKET;
  for (;;) {
    const offen = darf() ? lies().filter(o => (auchAbgelehnte || !o.abgelehnt) && !versucht.has(stand(o))) : [];
    if (!offen.length) return angekommen;
    const gleich = art(offen[0]);
    let zeichen = 0;
    const paket = offen.filter(o => art(o) === gleich).slice(0, groesse)
      .filter((o, i) => (zeichen += JSON.stringify(o).length) < PAKET_ZEICHEN || !i);
    const staende = new Set(paket.map(stand));
    let fehler = null;
    try { fehler = await sende(paket); } catch (e) { fehler = e; }
    if (!fehler) {
      staende.forEach(s => versucht.add(s));
      // Nur genau das Gesendete streichen. Wurde die Zeile inzwischen geändert,
      // steht der neue Stand in der Liste und geht als Nächstes raus.
      // Bei Versuchen gilt für ihn das Gesendete als Grundlage: es steht jetzt dort.
      schreib(lies().filter(o => !staende.has(stand(o))).map(o => {
        const war = o.row?.entries && paket.find(p => istVersuche(p.basis) && schluessel(p) === schluessel(o));
        if (!war) return o;
        const { gesendet, ...rest } = o;
        return { ...rest, basis: versucheVon(war.row) };
      }));
      angekommen += paket.length;
      groesse = Math.min(PAKET, groesse * 2);
      continue;
    }
    console.warn('Warteschlange:', fehler.message || fehler);
    if (!istAblehnung(fehler)) return angekommen;   // kein Netz: später noch einmal
    // Eine Zeile passt dem Server nicht: das Paket halbieren, bis sie allein
    // steht. Sie bleibt als abgelehnt stehen, der Rest geht weiter.
    if (paket.length > 1) { groesse = Math.ceil(paket.length / 2); continue; }
    const [gemeint] = staende;
    const zurueck = { ...paket[0], abgelehnt: { code: String(fehler.code), message: String(fehler.message || '') } };
    versucht.add(gemeint).add(stand(zurueck));
    schreib(lies().map(o => (stand(o) === gemeint ? zurueck : o)));
  }
}

const ZEITGRENZE_MS = 60000;
/**
 * Schwacher Empfang lässt Anfragen sonst minutenlang hängen. Besteht eine aus mehreren Schritten,
 * kommt sie als Funktion und sieht an `frist.vorbei`, dass niemand mehr wartet: Dann darf sie
 * nichts mehr schreiben, denn inzwischen kann ein neuerer Stand am Server sein.
 */
export const mitZeitgrenze = (anfrage, ms = ZEITGRENZE_MS) => {
  let uhr;
  const frist = { vorbei: false };
  const zuLang = new Promise(r => { uhr = setTimeout(() => { frist.vorbei = true; r({ error: { message: 'Zeit abgelaufen' } }); }, ms); });
  return Promise.race([typeof anfrage === 'function' ? anfrage(frist) : anfrage, zuLang]).finally(() => clearTimeout(uhr));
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

/** Für das Nachsenden im Takt: Läuft der vorige Versuch noch, beginnt kein neuer. Hängt der
 *  Server, stauten sie sich sonst. */
export function nacheinander(tun) {
  let laeuft = null;
  return () => (laeuft ??= tun().finally(() => { laeuft = null; }));
}

/** Serverstand plus alles, was noch wartet. Ohne das verschwände ein wartender
 *  Eintrag beim nächsten Neuladen aus der Liste, bis er nachgesendet ist. */
export function einblenden(liste, ops, entity) {
  const m = new Map((liste || []).map(x => [x.id, x]));
  for (const o of ops) {
    if (o.entity !== entity || !o.row) continue;
    const da = m.get(o.row.id);
    if (o.action === 'delete') m.delete(o.row.id);
    // Von hier geht ein Zählerstand für dieses Training hinaus: dann zählt der Plan auch
    // ein Training aus dem Vorrat weiter.
    else if (da || o.action !== 'update') m.set(o.row.id, { ...aufsetzen(da, o), ...(da?.ausVorrat && o.row.entries ? { ausVorrat: false } : {}) });
  }
  return [...m.values()];
}

/** Zwei Sportler wurden zusammengeführt: Wartendes geht an den, den es noch gibt. */
export const schreibeUm = (liste, von, nach) => liste.map(o => {
  if (o.row?.athlete_id !== von && o.info?.athlete_id !== von) return o;
  const { abgelehnt, ...rest } = o;
  return { ...rest,
    row: o.row.athlete_id === von ? { ...o.row, athlete_id: nach } : o.row,
    ...(o.info?.athlete_id === von ? { info: { ...o.info, athlete_id: nach } } : {}) };
});

/** Ein Sportler wurde gelöscht: Was von ihm noch wartet, geht mit. Der Server wiese es sonst für
 *  immer ab. Programme und Übungen bleiben ohne Sportler stehen, wie in der Datenbank. Genauso am
 *  iPhone (vergissWartendes). */
export const ohneSportler = (liste, id) => (liste.some(o => o.row?.athlete_id === id || o.info?.athlete_id === id)
  ? schreibeUm(liste.filter(o => ['program', 'exercise'].includes(o.entity)
    || (o.row?.athlete_id !== id && (o.row?.athlete_id || o.info?.athlete_id !== id))), id, null) : liste);

/**
 * Der Server lehnt eine neue Übung ab (23505), weil es sie bei diesem Sportler schon gibt:
 * Welche ist es? Steht die eigene schon dort, ist es die eigene. null: keine zu finden.
 * @param zeilen Übungen des Kontos am Server
 */
export function vorhandeneZu(row, zeilen) {
  const gleich = (f) => (z) => !!klein(row[f]) && klein(z[f]) === klein(row[f]);
  const da = (zeilen || []).filter(z => z.active !== false && !z.deleted_at
    && (z.owner_id || null) === (row.owner_id || null) && (z.athlete_id || null) === (row.athlete_id || null));
  return da.find(z => z.id === row.id) || da.find(gleich('uci_code')) || da.find(gleich('base_code')) || null;
}
const klein = (x) => String(x || '').trim().toLowerCase();

/** Statt der Übung `alt` gilt `neu`. Die Kennung steckt auch in den Übungen der Programme
 *  und in den Schlüsseln von Plänen, daher über den Text. */
export const mitUebung = (x, alt, neu) => { const text = JSON.stringify(x); return text?.includes(alt) ? JSON.parse(text.replaceAll(alt, neu)) : x; };
/** Die neue Übung `alt` gibt es am Server schon als `neu`: Ihr Eintrag fällt weg, alles
 *  Wartende hängt an der vorhandenen und wird noch einmal versucht. Kam `alt` hier nur aus dem
 *  Archiv zurück, bleibt sie dort; was sonst an ihr geändert wurde, geht noch hinaus. */
export const uebungErsetzen = (liste, alt, neu) => liste.flatMap(o => {
  if (schluessel(o) === 'exercise:' + alt) {
    const { active, ...rest } = o.row;
    return o.action === 'update' && Object.keys(rest).length > 1 ? [{ ...o, row: rest }] : [];
  }
  const um = mitUebung(o, alt, neu);
  if (um === o) return [o];
  const { abgelehnt, ...rest } = um;
  return [rest];
});

// Browser-Speicher voll oder gesperrt: dann hält der Arbeitsspeicher den Stand,
// solange das Fenster offen ist.
const nurHier = new Map();
export const istNurHier = (key) => nurHier.has(key);
export function liesSpeicher(key, leer) {
  if (nurHier.has(key)) return JSON.parse(nurHier.get(key));
  try { return JSON.parse(localStorage.getItem(key)) || leer; } catch { return leer; }
}
/** @returns false, wenn der Stand ein Schließen des Fensters nicht übersteht. */
export function schreibSpeicher(key, wert) {
  const text = JSON.stringify(wert);
  try { localStorage.setItem(key, text); nurHier.delete(key); return true; }
  catch { nurHier.set(key, text); return false; }
}
