// Ein Feedback ändern: Was geht hinaus? — geprüft in docs/feedbackeintrag-test.mjs.
//
// Bis 23.12.2026 schickte das Formular immer alle Felder. Was es nicht zeigen konnte, war
// danach weg: Eine Übung, die nicht in der eigenen Liste steht (Gruppe, oder nur Name und
// Nummer), wurde geleert, das eigene Konto stand als Geber da, und ein fehlender Tag war
// der Tag der Erfassung. Jetzt geht nur hinaus, was der Nutzer angefasst hat.

import { einblenden } from './warteschlange.js';

/** Steht in Übung oder „Von“, solange dort das Gespeicherte gilt. */
export const GESPEICHERT = '__gespeichert';

const text = (x) => String(x || '').trim();
const hatUebung = (e) => !!(e.exercise_ref || text(e.exercise_name) || text(e.exercise_code) || e.base_code);

/** Das Formular, wie es beim Öffnen eines Feedbacks steht. `tag`: der angezeigte Tag. */
export const formularAus = (e, noten, tag, ich) => ({
  athlet: e.athlete_id || '',
  uebung: hatUebung(e) ? GESPEICHERT : '',
  fehlerbild: e.fehlerbild || '', handlung: e.handlungsanweisung || '', datum: tag || '', gruppe: e.group_id || '',
  geber: e.given_by_user ? (e.given_by_user === ich ? 'me' : GESPEICHERT) : (text(e.given_by) ? 'other' : GESPEICHERT),
  geberName: e.given_by_user ? '' : (e.given_by || ''),
  dartfish: e.dartfish_url || '',
  noten: Object.fromEntries(noten.map(k => [k, e[k] || 0])),
});

/**
 * Die gewählte Übung, wie sie am Feedback stehen soll. Gibt es sie bei diesem Sportler (Kennung, sonst
 * Nummer), dann diese. Sonst nur Name, Nummer und Grundübung, ohne Kennung: aus dem Reglement gewählt
 * legt das keine Übung an, und die Übung eines anderen Sportlers wird nicht angehängt.
 */
export function uebungFuer(gewaehlt, liste) {
  if (!gewaehlt) return null;
  const nr = (e) => text(e.uci_code).toLowerCase();
  const seine = liste.find(e => gewaehlt.id && e.id === gewaehlt.id) || liste.find(e => nr(gewaehlt) && nr(e) === nr(gewaehlt));
  return seine ? { ...seine, base_code: gewaehlt.base_code || seine.base_code }
    : { id: null, name: gewaehlt.name, uci_code: gewaehlt.uci_code, base_code: gewaehlt.base_code };
}

// Immer alle vier zusammen, sonst passte die Grundübung nicht zur neuen Wahl.
// „fbx:“ sind Übungen, die es nur in der Anzeige gibt.
const uebungsFelder = (ex) => ({
  exercise_ref: (ex?.id && !String(ex.id).startsWith('fbx:') && ex.id) || null,
  exercise_name: ex?.name || '', exercise_code: ex?.uci_code || '', base_code: ex?.base_code || null,
});
const geberFelder = (f, ich) => (f.geber === 'me' ? { given_by_user: ich || null, given_by: '' } : { given_by_user: null, given_by: text(f.geberName) });

/** Alle Felder, für ein neues Feedback. `uebung`: die gewählte Übung oder null. */
export const neuesFeedback = (f, { uebung, ich, heute }) => ({
  athlete_id: f.athlet, ...uebungsFelder(uebung),
  fehlerbild: text(f.fehlerbild), handlungsanweisung: text(f.handlung), given_on: f.datum || heute, group_id: f.gruppe || null,
  ...geberFelder(f, ich), dartfish_url: text(f.dartfish),
  ...Object.fromEntries(Object.entries(f.noten).map(([k, v]) => [k, v || null])),
});

/** Nur das Geänderte: `war` ist das Formular beim Öffnen, `ist` das jetzige. Leer = nichts zu senden. */
export function geaendertesFeedback(entry, war, ist, { uebung, ich }) {
  const neu = {};
  if (ist.athlet && ist.athlet !== war.athlet) neu.athlete_id = ist.athlet;
  if (ist.uebung !== war.uebung && ist.uebung !== GESPEICHERT) Object.assign(neu, uebungsFelder(uebung));
  if (text(ist.fehlerbild) !== text(war.fehlerbild)) neu.fehlerbild = text(ist.fehlerbild);
  if (text(ist.handlung) !== text(war.handlung)) neu.handlungsanweisung = text(ist.handlung);
  if (ist.datum && ist.datum !== war.datum) neu.given_on = ist.datum;
  if (ist.gruppe !== war.gruppe) neu.group_id = ist.gruppe || null;
  if (ist.geber !== GESPEICHERT && (ist.geber !== war.geber || (ist.geber === 'other' && text(ist.geberName) !== text(war.geberName)))) Object.assign(neu, geberFelder(ist, ich));
  if (text(ist.dartfish) !== text(war.dartfish)) neu.dartfish_url = text(ist.dartfish);
  for (const k of Object.keys(ist.noten)) if ((ist.noten[k] || 0) !== (war.noten[k] || 0)) neu[k] = ist.noten[k] || null;
  return neu;
}

/**
 * Für die zugeklappte Zeile „Weitere Angaben“: Video und Einschätzung, ausgefüllt mit ihrem Wert
 * (Link ohne https://, Noten wie am fertigen Feedback), sonst nur als Wort. Vor dem 24.12.2026
 * sah ein ausgefülltes Formular zugeklappt aus wie ein leeres.
 * @param noten FB_RATINGS
 */
export function videoUndNoten(f, noten, t) {
  const link = text(f.dartfish).replace(/^https?:\/\/(www\.)?/i, '');
  return [link.length > 30 ? link.slice(0, 29) + '…' : link || t('feedback.video'),
    noten.filter(r => f.noten[r.key] > 0).map(r => `${t(r.label)} ${f.noten[r.key]}/4`).join(' · ') || t('fb.assessment')];
}

// ── Ohne Netz (E3): das Feedback steht in der Warteschlange, bis der Server es hat.

/** Was vom Formular in den Entwurf gehört, oder null. Beim Ändern nur, was abweicht: Der Rest
 *  könnte sich am Server ändern, solange der Entwurf liegt. */
export function entwurfAus(war, ist, entry) {
  const u = ist.uebung, kurz = { ...ist, uebung: u?.id !== undefined ? { id: u.id, name: u.name, uci_code: u.uci_code, base_code: u.base_code } : u };
  if (!entry) {
    return [ist.fehlerbild, ist.handlung, ist.dartfish, ist.geberName].some(text) || Object.values(ist.noten).some(Boolean) ? kurz : null;
  }
  const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const neu = Object.fromEntries(Object.entries(kurz).filter(([k]) => k !== 'noten' && !gleich(ist[k], war[k])));
  const noten = Object.fromEntries(Object.entries(ist.noten).filter(([k, v]) => v !== war.noten[k]));
  if (Object.keys(noten).length) neu.noten = noten;
  return Object.keys(neu).length ? neu : null;
}
/** Den Entwurf auf das Formular legen, wie es beim Öffnen steht. */
export const mitEntwurf = (war, stand) => (stand ? { ...war, ...stand, noten: { ...war.noten, ...stand.noten } } : war);

/**
 * Die Liste vom Server samt dem, was hier noch wartet, als `wartet: true`, oder 'abgelehnt',
 * wenn der Server es nicht nahm. `ids`: um diese Sportler geht es, andere fallen heraus.
 */
export function mitWartendem(liste, ops, ids, jetzt = new Date().toISOString()) {
  const offen = (ops || []).filter(o => o.entity === 'feedback');
  const art = new Map(offen.map(o => [o.row.id, o.abgelehnt ? 'abgelehnt' : true]));
  const alle = einblenden((liste || []).map(({ wartet, ...f }) => f), offen, 'feedback')
    .filter(f => ids.includes(f.athlete_id))
    .map(f => (art.has(f.id) ? { ...f, created_at: f.created_at || jetzt, wartet: art.get(f.id) } : f));
  const nach = (k) => (a, b) => String(b[k] || '').localeCompare(String(a[k] || ''));
  return offen.length ? alle.sort((a, b) => nach('given_on')(a, b) || nach('created_at')(a, b)) : alle;
}

/** Neu seit dem letzten Ansehen, nach dem Eintragen, nicht nach dem Tag. Das Eigene nie (E6).
 *  `created_by` allein reicht dafür nicht: Was über meinen QR-Code kommt, trägt mich als
 *  Ersteller, aber niemanden in `given_by_user`. */
export const istNeu = (f, gesehenBis, ich) => !!gesehenBis && (f.created_at || '') > gesehenBis
  && !(ich && f.created_by === ich && f.given_by_user === ich);

/**
 * Das Video zu einem Feedback: `{ href, host }`, oder null. Überall dieselbe Prüfung wie am iPhone:
 * nur ganze Adressen mit http oder https. Alles andere öffnete etwas anderes, als dasteht.
 */
export function videoVon(f) {
  try {
    const u = new URL(text(f?.dartfish_url));
    return ['http:', 'https:'].includes(u.protocol) && u.hostname ? { href: u.href, host: u.hostname.replace(/^www\./, '') } : null;
  } catch { return null; }
}

/** Die Einschätzung zu einem oder mehreren Feedbacks: Schnitt je Kategorie und über alle Noten.
 *  Nicht vergebene zählen nicht. `noten`: `[{ key, wert }]`. */
export function einschaetzung(eintraege, kategorien) {
  const werte = kategorien.map(key => [key, eintraege.map(f => f[key] || 0).filter(w => w > 0)]).filter(([, w]) => w.length);
  const mittel = (w) => w.reduce((a, b) => a + b, 0) / w.length;
  return { noten: werte.map(([key, w]) => ({ key, wert: mittel(w) })), schnitt: werte.length ? mittel(werte.flatMap(([, w]) => w)) : 0 };
}

/**
 * Wohin „Zur Übung“ führt: zu der Übung aus der Liste DIESES Sportlers, sonst null. Zuerst die Kennung,
 * dann die Nummer, zuletzt der ganze Name. Nennen die Einträge verschiedene Übungen, ist es keine:
 * Ihre Wettkämpfe stünden sonst unter dem Namen einer anderen.
 */
export function uebungZumFeedback(liste, { id = null, eintraege = [], code = '', name = '' }, nameVon = (e) => e.name) {
  const klein = (x) => text(x).toLowerCase(), da = liste.filter(e => !e.deleted_at);
  const eine = (treffer) => treffer.find(e => e.active !== false) || treffer[0] || null;
  if (id) return da.find(e => e.id === id) || null;
  const genannt = new Set(eintraege.map(f => f.exercise_ref).filter(Boolean)), seine = da.filter(e => genannt.has(e.id));
  if (seine.length) return seine.length === 1 ? seine[0] : code ? eine(seine.filter(e => klein(e.uci_code) === klein(code))) : null;
  if (text(code)) return eine(da.filter(e => klein(e.uci_code) === klein(code)));
  return text(name) ? eine(da.filter(e => [e.name, nameVon(e)].some(x => klein(x) === klein(name)))) : null;
}
