// =============================================================
// Feedback-Modul für ArtCyc Coach
// =============================================================
//
// Speichert Rückmeldungen ZUR APP zuerst in localStorage und schickt sie dann
// an den Server. Was nicht ankommt, bleibt liegen und geht später von selbst
// raus — auch ohne Anmeldung (Knopf im Rundbrief, ?feedback=1).
//
// API:
//   submitFeedback({ text, category, … }) -> Eintrag    speichert Eintrag
//   pushFeedbackToCloud(client, eintrag) -> {ok,status}  schickt ihn
//   flushFeedback(client)                                schickt Liegengebliebenes
//   feedbackFuer(uid) -> Eintrag[]                       Verlauf eines Kontos
//   clearFeedback(uid)                                   löscht diesen Verlauf
//   buildFeedbackMailto(entries) -> mailto-URL           baut Mail-Link
//
// Quellen ('source'):
//   'user' — manuell vom User über Settings
//   'ai'   — vom KI-Coach im Hintergrund vermerkt
//
// Die globale Funktion `window.artcycSubmitFeedback` wird im
// I18nProvider attached, sodass der KI-Coach (Edge-Function-Antwort)
// einen einfachen Call-Hook hat.
// =============================================================

import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase.js';
import { neueKennung } from './entwurf.js';

export const FEEDBACK_KEY = 'artcyc:feedback';
// Ziel-Adresse für den mailto:-Fallback (öffnet das System-Mail-Programm
// falls der Cloud-Upload fehlschlägt). Kann via Vite-Env-Var
// VITE_FEEDBACK_EMAIL überschrieben werden. Bewusst leer als Default,
// damit keine Privat-Mail im Repo steht — der Cloud-Upload (Edge
// Function) ist der primäre Pfad, der mailto-Fallback nur Notlösung.
export const FEEDBACK_EMAIL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_FEEDBACK_EMAIL) || '';

export function getFeedback() {
  try {
    const raw = localStorage.getItem(FEEDBACK_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

export function saveFeedback(list) {
  try { localStorage.setItem(FEEDBACK_KEY, JSON.stringify(list)); } catch {}
  // Das offene Formular zeigt den Verlauf und soll das Nachsenden mitbekommen.
  try { window.dispatchEvent(new Event('artcyc:feedback')); } catch {}
}

/** Der Verlauf eines Kontos (uid leer = ohne Anmeldung). Einträge von vor dem
 *  23.12.2026 kennen kein Konto; sie bleiben für Angemeldete sichtbar. */
export const feedbackFuer = (uid) =>
  getFeedback().filter(e => ('user_id' in e ? e.user_id === (uid || null) : !!uid));

/** Wartet noch und darf raus. KI-Notizen und alte Einträge ohne `user_id` nie.
 *  Auch Gesendetes kann offen sein: Anhänge stehen nur in der Mail, und die
 *  schickt der Server bei Andrang nicht. Der Text ist dann da, sie liegen noch hier. */
export const istOffen = (e) =>
  e.source === 'user' && e.user_id !== undefined && !e.rejected && (!e.synced || !!e.bilderOffen);

// Was im Formular steht, übersteht Schließen und Neuladen — je Konto ein Platz.
// Anhänge sind dafür zu groß, sie überstehen nur das Schließen.
const platz = (uid) => 'artcyc:feedback-entwurf:' + (uid || 'anon');
const entwurfAnhaenge = new Map();
export function liesFeedbackEntwurf(uid) {
  try {
    // Vor der Anmeldung angefangen: der Text zieht mit um.
    if (uid && !localStorage.getItem(platz(uid)) && localStorage.getItem(platz())) {
      localStorage.setItem(platz(uid), localStorage.getItem(platz()));
      localStorage.removeItem(platz());
    }
    return { anhaenge: entwurfAnhaenge.get(platz(uid)), ...JSON.parse(localStorage.getItem(platz(uid))) };
  } catch { return {}; }
}
/** Ohne zweiten Wert: Platz leeren. */
export function merkeFeedbackEntwurf(uid, { text = '', category, email, anhaenge } = {}) {
  entwurfAnhaenge.set(platz(uid), anhaenge);
  try {
    if (text.trim()) localStorage.setItem(platz(uid), JSON.stringify({ text, category, email: email || undefined }));
    else localStorage.removeItem(platz(uid));
  } catch { /* gesperrter Speicher */ }
}

export function submitFeedback({ text, category = 'other', source = 'user', attachments = null, user_id, contact_email }) {
  const t = (text || '').trim();
  if (!t) return null;
  // Attachments werden NICHT in localStorage gespeichert (zu groß) — nur
  // ein Hinweis-Stub mit Name+Größe, damit die History sieht dass was
  // angehängt war. Der tatsächliche Inhalt geht nur an die Edge-Function.
  const attachmentStubs = Array.isArray(attachments) && attachments.length
    ? attachments.map(a => ({ name: a.name, type: a.type, size: a.size }))
    : null;
  const entry = {
    id: neueKennung(),
    text: t,
    category,
    source,
    user_id, // null = ohne Anmeldung; fehlt bei KI-Notizen und Altbestand
    contact_email: contact_email || undefined,
    created_at: new Date().toISOString(),
    app_version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'unknown',
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 200) : '',
    // Ohne Parameter: in der vollen Adresse kann ein Einladungs-Code stehen.
    url: typeof location !== 'undefined' ? location.origin + location.pathname : '',
    attachments: attachmentStubs,
    synced: false // wird auf true gesetzt sobald Cloud-Upload geklappt hat
  };
  const list = getFeedback();
  list.unshift(entry); // neueste oben
  saveFeedback(list);
  return entry;
}

// Anhänge sind zu groß für localStorage. Bis sie angekommen sind, liegen sie in
// IndexedDB, wie am iPhone im App-Ordner. Sperrt der Browser das, halten sie bis
// zum Neuladen; danach steht in der Meldung, dass sie fehlen.
const anhaenge = new Map();
const lager = (modus, tun) => new Promise((ja, nein) => {
  const auf = indexedDB.open('artcyc-feedback', 1);
  auf.onupgradeneeded = () => auf.result.createObjectStore('bilder');
  auf.onerror = () => nein(auf.error);
  auf.onsuccess = () => {
    const tx = auf.result.transaction('bilder', modus);
    const r = tun(tx.objectStore('bilder'));
    tx.oncomplete = () => { auf.result.close(); ja(r?.result); };
    tx.onabort = () => { auf.result.close(); nein(tx.error); };
  };
});
const merkeBilder = (id, bilder) => {
  anhaenge.set(id, bilder);
  lager('readwrite', l => l.put(bilder, id)).catch(() => {});
};
const holeBilder = async (id) => anhaenge.get(id) || lager('readonly', l => l.get(id)).catch(() => undefined);
const vergissBilder = (eintraege) => {
  const ids = eintraege.filter(e => e.attachments).map(e => e.id);
  if (!ids.length) return;
  ids.forEach(id => anhaenge.delete(id));
  lager('readwrite', l => { ids.forEach(id => l.delete(id)); }).catch(() => {});
};
// Der Server hat nicht angenommen, oder der Versand mit Anhängen brach ab: nicht
// jede Minute wiederholen (jedes Mal Megabytes), erst beim nächsten Öffnen.
const vertagt = new Set();

// Je Eintrag nur ein Sender, auch über zwei offene Tabs: am Server zählt, was
// zuerst ankommt. Besetzt → {}.
const allein = (id, tun) => (navigator.locks
  ? navigator.locks.request('artcyc:feedback:' + id, { ifAvailable: true }, frei => (frei ? tun() : {})).catch(() => tun())
  : tun());

/**
 * Schickt einen Eintrag an die submit-feedback-Edge-Function (DB + Mail an den
 * Entwickler). Die id geht mit: kommt derselbe Eintrag zweimal an, legt der
 * Server ihn nur einmal ab.
 *
 * @param client      — Supabase-Client (gibt das JWT raus)
 * @param entry       — der Eintrag aus submitFeedback()
 * @param attachments — optional [{ name, type, content_base64 }]
 * @param website     — Honigtopf-Feld, bei Menschen leer
 * @returns {ok, status, rejected?, ohneBilder?} — status 0: gar nicht erst
 *   angekommen; ohneBilder: Text da, Anhänge folgen; {} = wird gerade schon verschickt
 */
export async function pushFeedbackToCloud(client, entry, attachments = null, website = '') {
  if (attachments?.length) merkeBilder(entry.id, attachments);
  return allein(entry.id, () => schicke(client, entry, website));
}

async function schicke(client, entry, website = '') {
  vertagt.delete(entry.id);
  // Ohne Netz sofort Bescheid geben; getSession() probiert es sonst bis zu 30 s.
  if (navigator.onLine === false) return { ok: false, status: 0 };
  let dabei;
  try {
    // Ohne Anmeldung geschrieben (null): geht immer anonym raus, auch wenn
    // inzwischen jemand angemeldet ist.
    let token = SUPABASE_ANON_KEY;
    if (entry.user_id !== null) {
      const { data: { session } } = await client.auth.getSession();
      // Nie unter einem anderen Konto senden — und nie still ohne Konto, wenn
      // sich nur die Anmeldung gerade nicht erneuern ließ.
      if (!session || session.user.id !== entry.user_id) return { ok: false, status: 0 };
      token = session.access_token;
    }
    dabei = entry.attachments ? await holeBilder(entry.id) : undefined;
    const fehlen = dabei ? 0 : (entry.attachments || []).length;
    if (entry.attachments) saveFeedback(getFeedback().map(e => (e.id === entry.id ? { ...e, versucht: Date.now() } : e)));
    const res = await fetch(SUPABASE_URL + '/functions/v1/submit-feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + token,
        'apikey': SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        id: entry.id,
        text: entry.text + (fehlen ? `\n\n[${fehlen} Anhänge konnten nicht mitgeschickt werden]` : ''),
        category: entry.category,
        source: entry.source,
        app_version: entry.app_version,
        user_agent: entry.user_agent,
        url: entry.url,
        contact_email: entry.contact_email,
        website: website || undefined,
        attachments: dabei,
      }),
      // Schwacher Empfang lässt Anfragen sonst minutenlang hängen.
      signal: AbortSignal.timeout?.(dabei ? 300000 : 60000),
    });
    // Inhalt abgelehnt: ein zweiter Versuch brächte dieselbe Antwort.
    const rejected = res.status === 400 || res.status === 413;
    const antwort = res.ok && dabei ? await res.json().catch(() => null) : null;
    // Nur wenn der Server unsere Kennung zurückgibt: sonst legt er bei jedem
    // Nachreichen dieselbe Meldung neu an.
    const ohneBilder = antwort?.mail_sent === false && antwort.id === entry.id;
    if (res.ok || rejected) {
      if (!ohneBilder) vergissBilder([entry]);
      // Die E-Mail wird nicht mehr gebraucht. Ohne Anmeldung verschwindet
      // Gesendetes ganz: am gemeinsamen Gerät sähe es sonst der Nächste.
      saveFeedback(getFeedback().flatMap(e => (e.id !== entry.id ? [e]
        : res.ok && e.user_id === null ? []
        // Einmal angekommen bleibt angekommen, auch wenn das Nachreichen scheitert.
        : [{ ...e, synced: e.synced || res.ok, rejected, bilderOffen: ohneBilder || undefined, contact_email: undefined }])));
    } else vertagt.add(entry.id);
    return { ok: res.ok, status: res.status, rejected, ohneBilder };
  } catch {
    if (dabei) vertagt.add(entry.id); // zu groß für diesen Empfang: nicht jede Minute
    return { ok: false, status: 0 };
  }
}

const NACHSENDEN_MS = 14 * 24 * 3600 * 1000;
// Anhänge allein höchstens alle 6 Stunden, sonst lüde jedes Öffnen sie neu hoch.
const BILDER_RUHE_MS = 6 * 3600 * 1000;
/**
 * Schickt, was liegen geblieben ist: erst das des GERADE angemeldeten Kontos,
 * dann was ohne Anmeldung geschrieben wurde (bleibt anonym). Meldungen anderer
 * Konten bleiben liegen. Älter als 14 Tage nur noch von Hand im Verlauf.
 *
 * @param imTakt — true: vom Zeitgeber, lässt Vertagtes aus
 */
export async function flushFeedback(client, imTakt = false) {
  const offen = () => getFeedback().filter(e => istOffen(e)
    && Date.now() - Date.parse(e.created_at) < NACHSENDEN_MS && !(imTakt && vertagt.has(e.id))
    && !(e.synced && Date.now() - e.versucht < BILDER_RUHE_MS));
  if (!offen().length) return;
  const { data: { session } } = await client.auth.getSession();
  const uid = session?.user?.id || null;
  for (const wer of uid ? [uid, null] : [null]) {
    for (const e of offen().filter(x => x.user_id === wer).reverse()) { // älteste zuerst
      // Noch einmal nachsehen: ein anderer Lauf oder Tab kann schneller gewesen sein.
      const r = await allein(e.id, () => (offen().some(x => x.id === e.id) ? schicke(client, e) : {}));
      if (r.status === 0) return; // kein Netz
      if (r.status === 429) break; // gebremst: beim nächsten Mal
    }
  }
}

// =============================================================
// Datei → base64 für Resend-Anhänge.
// Wir verwenden FileReader.readAsDataURL und schneiden den
// "data:...;base64,"-Prefix ab — was übrigbleibt ist reines base64.
// =============================================================
export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('FileReader gab kein DataURL zurück'));
        return;
      }
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(file);
  });
}

/** Nur den Verlauf dieses Kontos: Ungesendetes anderer Konten bleibt liegen. */
export function clearFeedback(uid) {
  const weg = new Set(feedbackFuer(uid).map(e => e.id));
  vergissBilder(feedbackFuer(uid));
  saveFeedback(getFeedback().filter(e => !weg.has(e.id)));
}

export function deleteFeedbackEntry(id) {
  saveFeedback(getFeedback().filter(e => e.id !== id));
}

/** Baut einen mailto:-Link mit allen Einträgen als pre-filled Mailtext. */
export function buildFeedbackMailto(entries) {
  const subject = encodeURIComponent('ArtCyc Coach — Feedback (' + entries.length + ' Einträge)');
  const lines = ['Feedback aus ArtCyc Coach:', ''];
  for (const e of entries) {
    const date = e.created_at ? new Date(e.created_at).toLocaleString('de-DE') : '?';
    lines.push('— ' + date + ' · ' + (e.category || 'other') + ' · von ' + (e.source === 'ai' ? 'KI-Coach' : 'User'));
    lines.push(e.text);
    lines.push('');
  }
  lines.push('---');
  lines.push('App-Version: ' + (typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'unknown'));
  lines.push('Browser: ' + (typeof navigator !== 'undefined' ? navigator.userAgent : '?'));
  const body = encodeURIComponent(lines.join('\n'));
  return 'mailto:' + FEEDBACK_EMAIL + '?subject=' + subject + '&body=' + body;
}

/**
 * Wird einmalig vom I18nProvider aufgerufen. Hängt eine globale Funktion
 * an `window` damit der KI-Coach-Chat (oder andere Helfer) Feedback
 * ohne React-Context absetzen kann.
 */
export function attachGlobalFeedbackBridge() {
  if (typeof window === 'undefined') return;
  window.artcycSubmitFeedback = (text, category, source) => submitFeedback({
    text,
    category: category || 'other',
    source: source || 'ai'
  });
}
