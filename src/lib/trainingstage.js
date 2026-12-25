// Trainingstage: was an einem Tag passiert ist, und in welcher Reihenfolge es dasteht. Grundlage für
// „Letztes Training“, „Ein Tag“ und „Alle Trainings“. Nur rechnen, keine Texte, keine Farben.
// Geprüft in docs/trainingstage-test.mjs. Gegenstück am iPhone: `trainingstag(datum:athleteId:)`.
import { aelter } from './datum.js';
import { neuesteZuerst } from './bloecke.js';
import { ohneBlockVersuche } from './wertung.js';

/** Der Kalendertag eines Eintrags, `JJJJ-MM-TT`, ohne Datum ''. */
export const tagVon = (x) => String(x?.date || '').slice(0, 10);

/** Einzelne Trainings. Was aus einem Block entstanden ist, gehört zum Block und zählt nie bei einer Übung. */
export const einzelne = ohneBlockVersuche;

/** Älteste Uhrzeit zuerst. Ohne Uhrzeit ist der Eintrag hier gerade erst entstanden, also der jüngste. */
const nachUhrzeit = (a, b) => String(a.created || '~').localeCompare(String(b.created || '~'));

/**
 * Alle Trainingstage, der neueste zuerst: jeder Tag mit einer Session, einem Programm oder einem Block.
 * → `[{ tag, sessions, programme, bloecke }]`. Sessions stehen in der Reihenfolge des Trainings,
 * Programme und Blöcke mit dem neuesten zuerst.
 */
export function trainingstage({ sessions = [], programme = [], bloecke = [] }) {
  const tage = new Map();
  const lege = (art, liste) => {
    for (const x of liste) {
      const tag = tagVon(x);
      if (!tag) continue;
      if (!tage.has(tag)) tage.set(tag, { tag, sessions: [], programme: [], bloecke: [] });
      tage.get(tag)[art].push(x);
    }
  };
  lege('sessions', einzelne(sessions).sort(nachUhrzeit));
  lege('programme', [...programme].sort((a, b) => aelter(b, a)));
  lege('bloecke', neuesteZuerst(bloecke));
  return [...tage.values()].sort((a, b) => (a.tag < b.tag ? 1 : -1));
}

const versucheVon = (s) => s.entries || [];
/** Die Quote in ganzen Prozent, ohne Versuche null. */
export const quoteAus = (geklappt, versuche) => (versuche > 0 ? Math.round(geklappt / versuche * 100) : null);

const summe = (sessions) => {
  const r = { versuche: 0, geklappt: 0, third: 0, fail: 0 };
  for (const s of sessions) for (const e of versucheVon(s)) { r.versuche++; if (e === 'success') r.geklappt++; else if (e === 'third') r.third++; else r.fail++; }
  return { ...r, quote: quoteAus(r.geklappt, r.versuche) };
};

/**
 * Die Übungen eines Tages, meiste Versuche zuerst, bei gleich vielen nach Namen. `name(session)` nennt
 * die Übung. Nur ganz ohne Versuche steht eine Übung am Ende.
 *
 * Wurde mit UND ohne Seil gefahren, stehen in `teile` beide getrennt: erst mit, dann ohne, zum Schluss
 * die Einträge ohne Angabe (`seil: null`). Sonst ist `teile` leer. `nurSeil`: durchweg mit Seil.
 */
export function uebungenAmTag(sessions, name = (s) => s.exerciseName || '') {
  const topf = new Map();
  for (const s of sessions || []) {
    const id = s.exerciseId || s.exerciseName || '?';
    if (!topf.has(id)) topf.set(id, { id, name: name(s), sessions: [] });
    topf.get(id).sessions.push(s);
  }
  return [...topf.values()].map(u => {
    const teil = (seil) => { const t = u.sessions.filter(s => (typeof s.withRope === 'boolean' ? s.withRope : null) === seil); return t.length ? { seil, sessions: t, ...summe(t) } : null; };
    const mit = teil(true), ohne = teil(false), offen = teil(null);
    return {
      ...u, ...summe(u.sessions),
      nurSeil: !!mit && !ohne && !offen,
      teile: mit?.versuche && ohne?.versuche ? [mit, ohne, offen].filter(Boolean) : [],
    };
  }).sort((a, b) => b.versuche - a.versuche || String(a.name).localeCompare(String(b.name)));
}

/** Serien, Übungen, Versuche eines Tages. Eine Übung ohne einen einzigen Versuch zählt nicht. */
export function tagesZahlen(tag) {
  const mitVersuch = (tag.sessions || []).filter(s => versucheVon(s).length);
  return {
    serien: (tag.sessions || []).length,
    uebungen: new Set(mitVersuch.map(s => s.exerciseId || s.exerciseName || '?')).size,
    versuche: mitVersuch.reduce((n, s) => n + versucheVon(s).length, 0),
  };
}

/**
 * Filter und Suche auf „Alle Trainings“. `von`: ab diesem Tag. `uebung`: nur diese Übung, dann ohne
 * Programme und Blöcke. `passt(eintrag, art)` entscheidet über das Suchwort, je Eintrag. Ein Tag, von
 * dem nichts übrig bleibt, fällt weg.
 */
export function filtereTage(tage, { von = '', uebung = '', passt = null } = {}) {
  return tage.filter(t => !von || t.tag >= von).map(t => {
    const nur = (art) => t[art].filter(x => (!uebung || (art === 'sessions' && x.exerciseId === uebung)) && (!passt || passt(x, art)));
    return { ...t, sessions: nur('sessions'), programme: nur('programme'), bloecke: nur('bloecke') };
  }).filter(t => t.sessions.length + t.programme.length + t.bloecke.length > 0);
}

/** Aufeinanderfolgende Einträge mit demselben Schlüssel zusammenfassen: Monate, Jahre. → `[{ schluessel, eintraege }]` */
export function gruppiert(liste, schluessel) {
  const raus = [];
  for (const x of liste) {
    const k = schluessel(x);
    if (raus.length && raus[raus.length - 1].schluessel === k) raus[raus.length - 1].eintraege.push(x);
    else raus.push({ schluessel: k, eintraege: [x] });
  }
  return raus;
}

/**
 * Dieselben Tage nach Übung geordnet: zuletzt trainierte zuerst, darin je Tag eine Zeile mit den Zahlen
 * dieses Tages. Programme und Blöcke gehören zu keiner einzelnen Übung und fehlen hier.
 */
export function nachUebung(tage, name) {
  const topf = new Map();
  for (const t of tage) for (const u of uebungenAmTag(t.sessions, name)) {
    if (!topf.has(u.id)) topf.set(u.id, { id: u.id, name: u.name, tage: [] });
    topf.get(u.id).tage.push({ tag: t.tag, versuche: u.versuche, geklappt: u.geklappt, quote: u.quote, sessions: u.sessions.length });
  }
  return [...topf.values()];
}

/**
 * Das Beste, bei Gleichstand das ÄLTESTE: der Tag, an dem die Bestleistung zuerst da war. `kleinster`
 * für Zeiten und Abzüge. `wert(x)` null = zählt nicht. Gilt überall (Bauvorlage, Abschnitt 2).
 */
export function erstesBestes(liste, wert, { kleinster = false, eintrag = (x) => x } = {}) {
  let bestes = null;
  for (const x of [...(liste || [])].sort((a, b) => aelter(eintrag(a), eintrag(b)))) {
    const w = wert(x);
    if (w == null || !Number.isFinite(Number(w))) continue;
    if (!bestes || (kleinster ? w < wert(bestes) : w > wert(bestes))) bestes = x;
  }
  return bestes;
}

/**
 * Die Zahlen der vier Kacheln, in Training und Wettkampf dieselben. `liste`: `[{ c, wert }]` mit dem
 * Eintrag und seinem Ergebnis (null = keins). `ab12`: der Tag vor zwölf Monaten, `jahr`: dieses Jahr.
 */
export function ueberblick(liste, { ab12, jahr }) {
  const mit = liste.filter(x => x.wert != null);
  const jung = mit.filter(x => tagVon(x.c) >= ab12);
  const sortiert = [...liste].sort((a, b) => aelter(b.c, a.c));
  return {
    bestes: erstesBestes(mit, x => x.wert, { eintrag: x => x.c }),
    schnitt: jung.length ? jung.reduce((s, x) => s + x.wert, 0) / jung.length : null,
    imSchnitt: jung.length,
    letzter: sortiert[0] || null,
    letzterMitErgebnis: sortiert.find(x => x.wert != null) || null,
    anzahl: liste.length,
    imJahr: liste.filter(x => tagVon(x.c).startsWith(String(jahr))).length,
  };
}

/** Bestzeit (mit dem ersten Tag, an dem sie da war), Schnitt und Quote EINES Blocks. */
export function blockZahlen(laeufe) {
  const zeit = (r) => { const s = Number(r.seconds); return r.seconds != null && Number.isFinite(s) && s > 0 ? s : null; };
  const zeiten = laeufe.map(zeit).filter(s => s != null);
  // Ohne Urteil ist ein Lauf kein Misserfolg, er zählt in der Quote nicht mit.
  const beurteilt = laeufe.filter(r => typeof r.ok === 'boolean');
  const soll = laeufe.map(r => Number(r.target_seconds)).find(s => Number.isFinite(s) && s > 0);
  const geklappt = beurteilt.filter(r => r.ok).length;
  return {
    gefahren: laeufe.length,
    bestzeit: erstesBestes(laeufe, zeit, { kleinster: true }),
    schnitt: zeiten.length ? zeiten.reduce((a, b) => a + b, 0) / zeiten.length : null,
    sollzeit: soll ?? null,
    geklappt, beurteilt: beurteilt.length, quote: quoteAus(geklappt, beurteilt.length),
  };
}

/**
 * Wie sich die Quote EINER Übung zuletzt verändert hat: die letzten 28 Tage gegen die 28 davor.
 * `heute` als `JJJJ-MM-TT`. → `{ quote, richtung }`: `richtung` 1, -1 oder 0 (weniger als fünf Punkte),
 * null, wenn einer der beiden Zeiträume leer ist. `quote` null: in den letzten 28 Tagen nichts versucht.
 * Versuche aus Blöcken zählen nicht. Erklärtext: `training.rateFooter`.
 */
export function vierWochen(sessions, heute) {
  const vor = (n) => { const d = new Date(heute + 'T12:00:00'); d.setDate(d.getDate() - n); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
  const ab = vor(28), davorAb = vor(56), liste = einzelne(sessions);
  const { quote } = summe(liste.filter(s => tagVon(s) >= ab)), davor = summe(liste.filter(s => tagVon(s) >= davorAb && tagVon(s) < ab)).quote;
  const d = quote == null || davor == null ? null : quote - davor;
  return { quote, richtung: d == null ? null : d >= 5 ? 1 : d <= -5 ? -1 : 0 };
}
