import { createClient } from '@supabase/supabase-js';
import { normClub } from './clubs.js';
import { ZIEL_MERKMALE, zielAenderung } from './ziele.js';
import { aufsetzen, grundlage, istVersuche, versucheVon } from './warteschlange.js';
import { alsPaar } from './bogenkopie.js';
import { meineGruppen, namenAusZeilen } from './gruppen.js';
import { kiErlaubt } from './kierlaubnis.js';
import { keineVerbindung, linkFehler } from './meldungen.js';
import { meinPapierkorb, sichtbareSportler } from './sichtbar.js';
import { darfZiele } from './ziele.js';
import { createDemoClient, demoRequested } from './demoBackend.js';

// Anon-Key ist explizit als public gedacht und durch Row Level Security
// in der DB abgesichert — kann/darf im Frontend stehen.
export const SUPABASE_URL = 'https://cpxsfctijcsezkspjlxy.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNweHNmY3RpamNzZXprc3BqbHh5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc4MjA0NzUsImV4cCI6MjA5MzM5NjQ3NX0.kbEF8fYUUoznrQMdmAKvoGQ03kSTCh3qN505Af9yNS4';

// Recovery-Marker SYNCHRON beim Modul-Load festhalten — BEVOR createClient mit
// detectSessionInUrl die Auth-Parameter aus der URL entfernt. Sonst gibt es ein
// Race: ein Passwort-Reset-Link (?type=recovery&code=…) wird teils als normaler
// Login verarbeitet und der Nutzer landet auf der Startseite statt im
// „Neues Passwort setzen"-Screen. Dieses Flag ist die zuverlässige Quelle.
export const RECOVERY_FROM_URL = (() => {
  try {
    if (typeof window === 'undefined') return false;
    const sp = new URLSearchParams(window.location.search || '');
    const hp = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    return sp.get('type') === 'recovery' || hp.get('type') === 'recovery';
  } catch { return false; }
})();

// Token-Hash eines token-basierten Recovery-Links (?token_hash=…&type=recovery).
// Dieser Flow funktioniert in JEDEM Browser/jeder App, weil verifyOtp KEINEN
// PKCE-Verifier braucht (im Gegensatz zum ?code=-Flow) — also auch, wenn der
// Reset in der PWA/TestFlight angefordert und der Mail-Link woanders geöffnet wird.
export const RECOVERY_TOKEN_HASH = (() => {
  try {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search || '').get('token_hash');
  } catch { return null; }
})();

// Token-Hash eines Impersonation-Links aus der Admin-Ansicht (?token_hash=…&type=magiclink).
// Der Supabase-verify-Link leitet mit #access_token zurück — das ist ein Implicit-Callback,
// den der PKCE-Client als „Not a valid PKCE flow url" verwirft und dabei die gespeicherte
// Session löscht (Ruben landete so auf dem Login, 27.09.). verifyOtp braucht keine Rückleitung.
export const MAGIC_TOKEN_HASH = (() => {
  try {
    if (typeof window === 'undefined') return null;
    const sp = new URLSearchParams(window.location.search || '');
    return sp.get('type') === 'magiclink' ? sp.get('token_hash') : null;
  } catch { return null; }
})();

// Einen Code aus der Adresszeile merken, bis er eingelöst ist.
//
// ⚠️ Das lag bis zum 16.12.2026 im sessionStorage — und sessionStorage gehört
// EINEM Tab. Genau daran ist Dieter Maute am 15.12. gescheitert:
//
//   1. Einladungs-Mail → Link geklickt → Tab A kennt den Token
//   2. Konto angelegt → Supabase schickt eine Bestätigungsmail
//   3. Bestätigungslink im Mailprogramm geklickt → NEUER Tab B
//   4. Tab B ist angemeldet, weiß aber nichts vom Token aus Tab A
//
// Er landete in einer leeren App, fand die Einladung nicht und hat sich fünf
// Minuten später selbst eine Gruppe „OptF" angelegt. Der alte Kommentar hier
// nannte den Bestätigungslink sogar als Grund — nur hilft sessionStorage
// dagegen eben nicht.
//
// localStorage überlebt den Tabwechsel. Damit kein uralter Code ewig liegen
// bleibt (einer, der nie eingelöst wurde), steht das Datum dabei: nach zwei
// Wochen ist er weg. Das ist dieselbe Frist, die eine Einladung hat.
const CODE_HALTBAR_MS = 14 * 24 * 60 * 60 * 1000;

function codeMerken(schluessel, wert) {
  try { localStorage.setItem(schluessel, JSON.stringify({ wert, am: Date.now() })); } catch { /* egal */ }
}

function codeHolen(schluessel) {
  try {
    const roh = localStorage.getItem(schluessel);
    if (!roh) return null;
    // Bis 16.12.2026 stand hier der nackte Code (und im sessionStorage). Beides
    // weiter lesen können, sonst verliert jemand mitten im Vorgang seinen Link.
    let o;
    try { o = JSON.parse(roh); } catch { o = { wert: roh, am: Date.now() }; }
    if (!o || typeof o !== 'object' || !o.wert) return null;
    if (Date.now() - (o.am || 0) > CODE_HALTBAR_MS) { codeVergessen(schluessel); return null; }
    return o.wert;
  } catch { return null; }
}

function codeVergessen(schluessel, param) {
  try { localStorage.removeItem(schluessel); } catch { /* egal */ }
  try { sessionStorage.removeItem(schluessel); } catch { /* egal */ }
  // Auch aus der Adresse, sonst löst das nächste Neuladen ihn noch einmal ein.
  try {
    const u = new URL(window.location.href);
    if (!param || !u.searchParams.has(param)) return;
    u.searchParams.delete(param);
    window.history.replaceState(window.history.state, '', u.pathname + (u.search || '') + u.hash);
  } catch { /* egal */ }
}

function codeAusAdresse(param, schluessel) {
  try {
    if (typeof window === 'undefined') return null;
    const aus = new URLSearchParams(window.location.search || '').get(param);
    if (aus) { codeMerken(schluessel, aus); return aus; }
    // Der alte Platz zuerst: wer den Vorgang gerade offen hat, soll ihn
    // zu Ende bringen können, auch wenn diese Fassung frisch geladen ist.
    try {
      const alt = sessionStorage.getItem(schluessel);
      if (alt) { codeMerken(schluessel, alt); return alt; }
    } catch { /* egal */ }
    return codeHolen(schluessel);
  } catch { return null; }
}

// Token einer Gruppen-Einladung (?einladung=…). Beim Modulladen gelesen, weil
// der Link auch bei NICHT angemeldeten Leuten ankommt: die Anmeldung läuft
// dazwischen, und danach muss der Token noch da sein.
export const INVITE_TOKEN = codeAusAdresse('einladung', 'artcyc:einladung');

// Code aus einem Gruppen-Link (?gruppe=…). Derselbe Mechanismus wie beim
// Einladungs-Token: Er muss eine Anmeldung überstehen, die dazwischen liegt.
export const GROUP_LINK_CODE = codeAusAdresse('gruppe', 'artcyc:gruppenlink');

// Code aus einem Sportler-Link (?sportler=…). Damit gibt ein Trainer die
// Daten eines Sportlers an dessen eigenes Konto weiter.
//
// Es gibt den Weg über den Code schon länger — der Sportler tippt sechs
// Zeichen ein. Der Link ist nur die bequeme Verpackung davon: derselbe Code,
// derselbe Einlöse-Vorgang, nur ohne Abtippen.
//
// ⚠️ Es geht KEINE Mail raus. Ruben am 14.12.2026: „Die E-Mails sollen nicht
// automatisch an die Sportler rausgehen, das ist wichtig." Der Trainer
// bekommt den Link und gibt ihn selbst weiter — über den Weg, den er mit
// diesem Sportler ohnehin nutzt.
//
// Wie die beiden oben gemerkt, weil eine Anmeldung dazwischen liegt: Wer den
// Link bekommt, hat oft noch kein Konto.
export const ATHLETE_LINK_CODE = codeAusAdresse('sportler', 'artcyc:sportlerlink');

export const clearAthleteLinkCode = () => codeVergessen('artcyc:sportlerlink', 'sportler');

// Code aus einer Trainer-Einladung (?trainer=…). Gibt VOLLEN Zugriff auf
// einen Sportler — Trainings, Quoten, Ziele, Wettkämpfe —, nicht nur die
// Rückmeldungen wie eine Gruppe. Deshalb geht er an eine Adresse und gilt
// für einen Sportler.
//
// Technisch derselbe Code, den man auch abtippen kann; der Link spart nur
// das Abtippen. Eingelöst wird er über `redeem_athlete_code`, das die
// coach_invites kennt.
export const COACH_LINK_CODE = codeAusAdresse('trainer', 'artcyc:trainerlink');

export const clearCoachLinkCode = () => codeVergessen('artcyc:trainerlink', 'trainer');

/// Worum geht es — schon VOR der Anmeldung. Gibt nur den Namen des Sportlers
/// und den des Einladenden heraus, keine Daten.
export async function coachInviteInfo(code) {
  const { data, error } = await supabase.rpc('coach_invite_info', { input_code: code });
  if (error) return { data: null, error: { message: error.message } };
  return { data, error: null };
}

/// Trainer-Einladung per E-Mail verschicken.
export async function sendCoachInvite(athleteId, email, { label = null, dry = false } = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: { message: 'Nicht angemeldet' } };
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-coach-invite`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ athleteId, email, label, dry }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) return { error: { message: j.error || `Fehler ${res.status}` } };
    return { data: j };
  } catch (e) {
    return { error: { message: String(e.message || e) } };
  }
}

// Sportler- und Rückmelde-Links zeigen auf /web/gruppen, am iPhone genauso. Die Fassung 1.3.8 aus
// dem Store reißt /web?sportler= und /web?rueckmeldung= an sich und zeigt dann nichts. So gehen
// sie im Browser auf. Gelesen werden beide Formen; hier zählt nur, was hinter dem „?“ steht.
const linkUrl = (param, code) => `${import.meta.env.DEV && typeof window !== 'undefined' ? window.location.origin : 'https://artcyc.app'}/web/gruppen?${param}=${encodeURIComponent(code)}`;
/// Der Link, den der Trainer weitergibt.
export const athleteLinkUrl = (code) => linkUrl('sportler', code);

// Code aus einem Rückmelde-Link (?rueckmeldung=…). ANDERS als die beiden
// oben: der wandert bewusst NICHT in den sessionStorage. Hier liegt keine
// Anmeldung dazwischen, die überbrückt werden müsste — der ganze Sinn ist ja,
// dass man ohne Konto abgibt. Und wer fertig ist, soll beim nächsten Besuch
// nicht wieder im Formular landen.
export const FEEDBACK_LINK_CODE = (() => {
  try {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search || '').get('rueckmeldung');
  } catch { return null; }
})();

export const clearGroupLinkCode = () => codeVergessen('artcyc:gruppenlink', 'gruppe');

export const clearInviteToken = () => codeVergessen('artcyc:einladung', 'einladung');

// Demo-Modus NUR in der lokalen Entwicklung (`npm run dev`, /web?demo): ein Speicher im
// Browser statt der echten Datenbank, damit sich alles ohne Login testen lässt.
// `import.meta.env.DEV` ist im Produktions-Build fest `false` — der Zweig und das
// Demo-Modul fallen dort weg (geprüft: kein „artcyc:demo-db" im Live-Bundle).
export const DEMO_MODE = import.meta.env.DEV && demoRequested();

const SITZUNG_KEY = 'sb-cpxsfctijcsezkspjlxy-auth-token';   // wie supabase-js ihn selbst bildet
/** Die Anmeldung läuft nach einer Stunde ab und lässt sich ohne Netz nicht erneuern.
 *  supabase-js meldet dann „nicht angemeldet“, lässt sie aber liegen; erst Abmelden
 *  oder ein Nein vom Server räumt sie weg. */
export function gespeicherteSitzung() {
  if (DEMO_MODE) return null;
  try { const s = JSON.parse(localStorage.getItem(SITZUNG_KEY)); return s?.refresh_token && s.user?.id ? s : null; } catch { return null; }
}
/** Abmelden, nur auf diesem Gerät: Ohne „local“ meldet Supabase alle Geräte ab, und Tablet und
 *  Handy standen Stunden später ohne Meldung da.
 *  Auch ohne Netz: dort scheitert signOut und ließe die Anmeldung liegen.
 *  @returns false: Seite neu laden. Was von signOut oder vom Erneuern noch hängt, träfe
 *  sonst den, der sich als Nächster anmeldet. */
export async function abmelden() {
  const { error } = navigator.onLine === false ? { error: true } : await Promise.race([
    supabase.auth.signOut({ scope: 'local' }).catch(error => ({ error })), new Promise(r => { setTimeout(r, 3000, { error: true }); })]);
  if (error) try { localStorage.removeItem(SITZUNG_KEY); } catch { /* egal */ }
  return !error;
}

/** Läuft der Zugang ab und lässt er sich gerade nicht erneuern, schickt supabase-js die
 *  Anfrage ohne Anmeldung hinaus. Die Datenbank antwortet dann nicht mit einem Fehler, sondern
 *  mit einer leeren Liste, und in der App stand „noch kein Feedback“. Deshalb geht der alte
 *  Zugang mit: Gilt er noch, kommen die Daten, sonst ein Fehler, den die App als Fehler zeigt. */
const OHNE_ANMELDUNG = 'Bearer ' + SUPABASE_ANON_KEY;
const mitAnmeldung = (url, init) => {
  if (String(url).includes('/rest/v1/') && init?.headers?.get?.('Authorization') === OHNE_ANMELDUNG) {
    const s = gespeicherteSitzung();
    if (s) init.headers.set('Authorization', 'Bearer ' + s.access_token);
  }
  return fetch(url, init);
};

export const supabase = DEMO_MODE ? createDemoClient() : createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: mitAnmeldung },
  auth: {
    storageKey: SITZUNG_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce'
  }
});

// Synchron abrufbare User-ID (für Besitz-Prüfungen in Ansichten ohne Session-Prop).
// Wird über den Auth-Listener aktuell gehalten; vor dem ersten Ereignis aus der
// gespeicherten Session gefüllt — sofort, denn getSession() versucht ohne Netz erst lange
// zu erneuern, und ohne Kennung landen Entwürfe daneben und fremde Übungen in der Auswahl.
let _currentUserId = gespeicherteSitzung()?.user?.id || null;
supabase.auth.getSession().then(({ data }) => { _currentUserId = (data?.session || gespeicherteSitzung())?.user?.id || null; }).catch(() => {});
let _nutzer = null;   // nur gebraucht, wenn der Browser das Speichern sperrt
supabase.auth.onAuthStateChange((_evt, s) => { _nutzer = s?.user || null; _currentUserId = (s || gespeicherteSitzung())?.user?.id || null; });
export function currentUserId() { return _currentUserId; }

/** Wer angemeldet ist, ohne den Server zu fragen. `auth.getUser()` tat das bei jedem Aufruf
 *  und hielt so lange die Sperre auf der Anmeldung: Bei schlechtem Empfang brachen dadurch die
 *  Abfragen daneben ab, und in der App stand „Du bist in keiner Gruppe“. Ob die Anmeldung
 *  noch gilt, prüft die Datenbank bei jeder Anfrage selbst. */
export async function angemeldet() {
  if (DEMO_MODE) return supabase.auth.getUser();
  return { data: { user: gespeicherteSitzung()?.user || _nutzer } };
}

export async function getCurrentProfile() {
  const { data: { user } } = await angemeldet();
  if (!user) return null;
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();
  return profile ? { ...profile, email: user.email } : null;
}

// Setzt den Vornamen/Anzeigenamen (profiles.display_name) + spiegelt ihn in den
// eigenen Sportler-Eintrag (athletes.name) und die Auth-Metadaten.
export async function updateMyDisplayName(name) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const clean = (name || '').trim();
  if (!clean) return { error: { message: 'Vorname darf nicht leer sein' } };
  const { data, error } = await supabase
    .from('profiles').update({ display_name: clean }).eq('id', user.id).select().single();
  try { await supabase.from('athletes').update({ name: clean }).eq('auth_user_id', user.id); } catch { /* egal */ }
  try { await supabase.auth.updateUser({ data: { display_name: clean } }); } catch { /* egal */ }
  return { data, error };
}

// Setzt den Nachnamen des aktuell eingeloggten Users (profiles.last_name).
// Wird beim Nachtrag-Pop-up für Bestands-User genutzt. Schreibt zusätzlich
// in die Auth-Metadaten, damit der Wert konsistent bleibt.
export async function updateMyLastName(lastName) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const clean = (lastName || '').trim();
  const { data, error } = await supabase
    .from('profiles')
    .update({ last_name: clean })
    .eq('id', user.id)
    .select()
    .single();
  // Nachname auch in den eigenen Sportler-Eintrag spiegeln, damit er im
  // Sportler-Editor auftaucht (sonst bleibt athletes.last_name leer).
  try { await supabase.from('athletes').update({ last_name: clean }).eq('auth_user_id', user.id); } catch { /* egal */ }
  // Best-effort: Auth-Metadaten mitschreiben (nicht zwingend für die App).
  try { await supabase.auth.updateUser({ data: { last_name: clean } }); } catch { /* egal */ }
  return { data, error };
}

// Setzt die Lizenznummer (profiles.license_no) des eingeloggten Users.
export async function updateMyLicense(licenseNo) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const clean = (licenseNo || '').trim();
  const { data, error } = await supabase
    .from('profiles')
    .update({ license_no: clean })
    .eq('id', user.id)
    .select()
    .single();
  return { data, error };
}

// Schreibt eine (z. B. aus einem Wertungsbogen erkannte) Lizenznummer in das
// eigene Profil — aber NUR, wenn dort noch keine hinterlegt ist (nie
// überschreiben). Best effort für die PDF-Auto-Erkennung.
export async function saveLicenseIfEmpty(licenseNo) {
  const clean = (licenseNo || '').trim();
  if (!clean) return { skipped: true };
  const { data: { user } } = await angemeldet();
  if (!user) return { skipped: true };
  const { data: prof } = await supabase
    .from('profiles').select('license_no').eq('id', user.id).maybeSingle();
  if (prof && (prof.license_no || '').trim()) return { skipped: true };
  const { error } = await supabase.from('profiles').update({ license_no: clean }).eq('id', user.id);
  return { error, saved: !error };
}

// Setzt den Verein (athletes.notes) des eigenen Sportler-Eintrags.
export async function updateMyClub(club) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const clean = (club || '').trim();
  const { data, error } = await supabase
    .from('athletes')
    .update({ notes: clean })
    .eq('auth_user_id', user.id)
    .select()
    .maybeSingle();
  return { data, error };
}

// =============================================================
// Cloud-Snapshot (Phase 3a — JSONB-basierte Datensynchronisation)
// =============================================================

// Der eigene Snapshot. „Nicht gelesen“ (error) und „gibt es nicht“ (data null)
// sind zwei verschiedene Antworten: nach einem Fehler darf nicht geschrieben werden.
export async function leseSnapshot(targetUserId = null) {
  const user_id = targetUserId || (await angemeldet()).data.user?.id;
  if (!user_id) return { data: null, error: { message: 'Nicht angemeldet' } };
  return supabase.from('user_data_snapshots').select('data, updated_at').eq('user_id', user_id).maybeSingle();
}
// `seit`: updated_at vom Lesen, genau derselbe Text. Steht dort inzwischen etwas anderes,
// wird nichts geschrieben (belegt), siehe abgleichen in lib/plaene.js.
export async function aendereSnapshot(stand, seit) {
  const user_id = (await angemeldet()).data.user?.id;
  if (!user_id) return { error: { message: 'Nicht angemeldet' } };
  const zeile = supabase.from('user_data_snapshots')
    .update({ data: stand, updated_at: new Date().toISOString() }).eq('user_id', user_id);
  const { data, error } = await (seit ? zeile.eq('updated_at', seit) : zeile.is('updated_at', null)).select('user_id');
  return { error, belegt: !error && !data?.length };
}
// insert statt upsert: eine doch vorhandene Zeile wird so nie ersetzt.
export async function legeSnapshotAn(stand) {
  const user_id = (await angemeldet()).data.user?.id;
  if (!user_id) return { error: { message: 'Nicht angemeldet' } };
  const { error } = await supabase.from('user_data_snapshots').insert({ user_id, data: stand });
  return { error };
}

// =============================================================
// Athletes — relationale Tabelle (Phase 9a)
// =============================================================
// Sichtbar für: eigenen Eintrag, vom Coach erstellte Einträge, Admin sieht alle.
// Schreibrechte: Coach/Admin können anlegen, eigener User + Coach können editieren.

// Lädt alle Profiles (Display-Name + Rolle) für Anzeige.
// RLS erlaubt allen Authenticated das Lesen der Profile-Tabelle.
//
// ⚠️ null heißt hier und bei allen Abfragen unten, die das so sagen: nicht geladen. Eine
// leere Liste behauptet „gibt es nicht“, und genau das stand dann auf der Seite.
export async function fetchProfiles() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, role, display_name, last_name');
  if (error) {
    console.warn('Profiles fetch fehlgeschlagen:', error.message);
    return null;
  }
  return data || [];
}

// null bei Fehler: eine leere Liste hieße, der gewählte Sportler ist keiner mehr.
export async function fetchAthletes() {
  const { data, error } = await supabase
    .from('athletes')
    // OHNE `claim_code` und `join_code`: die Datenbank gibt sie seit dem
    // 11.12.2026 nicht mehr breit heraus. Wer sie braucht, holt sie je Sportler
    // über `fetchAthleteCodes` — sonst könnte eine Gruppenleitung den Code
    // eines Mitglieds lesen und dessen Eintrag übernehmen.
    .select('id, name, last_name, type, discipline, notes, email, auth_user_id, created_by_coach_id, created_at')
    .order('created_at', { ascending: true });
  if (error) {
    console.warn('Athletes fetch fehlgeschlagen:', error.message);
    return null;
  }
  return data || [];
}

export async function createAthlete({ name, last_name = '', type = 'athlete', notes = '', email = '' }) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const payload = {
    name,
    last_name: last_name || '',
    type,
    notes: notes || '',
    email: email || '',
    created_by_coach_id: user.id
  };
  const { data, error } = await supabase
    .from('athletes')
    .insert(payload)
    .select()
    .single();
  return { data, error };
}

export async function updateAthlete(id, fields) {
  const { data, error } = await supabase
    .from('athletes')
    .update(fields)
    .eq('id', id)
    .select()
    .single();
  return { data, error };
}

export async function deleteAthlete(id) {
  const { data, error } = await supabase.from('athletes').delete().eq('id', id).select('id');
  // Wer nicht löschen darf, trifft keine Zeile, und das ohne Fehler.
  return { error: error || (data.length ? null : NICHT_GEFUNDEN) };
}

// Athleten zusammenführen: hängt alle Daten des Quell-Athleten (Platzhalter)
// auf das echte Ziel-Konto um und löscht die Quelle (SECURITY-DEFINER-RPC).
export async function mergeAthlete(sourceId, targetId) {
  const { error } = await supabase.rpc('merge_athlete', { p_source: sourceId, p_target: targetId });
  return { error };
}

// Trainings/Wettkämpfe auf einen anderen Sportler/ein Team verschieben, OHNE die
// Quelle zu löschen (RPC move_athlete_data). Fall: eigene Daten importiert, danach
// Team angelegt → Daten gehören ins Team.
export async function moveAthleteData(sourceId, targetId, { sessions = true, competitions = true } = {}) {
  const { data, error } = await supabase.rpc('move_athlete_data', {
    p_source: sourceId, p_target: targetId, p_sessions: sessions, p_competitions: competitions
  });
  return { data, error };
}

// Feedback-Anzahl je Athlet (alle sichtbaren, RLS-gefiltert) — damit man in der
// Sportler-Liste sieht, an welchem Athleten Feedback hängt (z. B. Platzhalter).
export async function fetchFeedbackCounts() {
  const { data, error } = await supabase.from('feedback_entries').select('athlete_id');
  if (error) { console.warn('feedback counts fehlgeschlagen:', error.message); return {}; }
  const counts = {};
  for (const r of (data || [])) if (r.athlete_id) counts[r.athlete_id] = (counts[r.athlete_id] || 0) + 1;
  return counts;
}

// =============================================================
// FEEDBACK — Coaching-Feedback pro Übung (+ Sportler/Team).
// Sichtbarkeit via RLS (can_access_athlete) — eigene + Trainer + Team.
// =============================================================

// Lädt alle Feedbacks für ein Subjekt (Sportler oder Team). Optional auf eine
// Übung gefiltert (exercise_ref ODER exercise_code). null bei Fehler.
export async function fetchFeedback(athleteId) {
  if (!athleteId) return [];
  const { data, error } = await supabase
    .from('feedback_entries')
    .select('*')
    .eq('athlete_id', athleteId)
    .is('deleted_at', null)
    .order('given_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) { console.warn('feedback fetch fehlgeschlagen:', error.message); return null; }
  return data || [];
}

// Alle Rückmeldungen MEHRERER Sportler auf einmal — für die Gruppen-Übersicht
// des Lehrgangsleiters. Mitglied für Mitglied wären das bei einem Kader fünfzehn
// Abfragen für eine einzige Liste.
//
// Was zurückkommt, entscheidet weiterhin RLS (`group_feedback_access`); die
// Liste muss trotzdem client-seitig auf die Mitglieder DIESER Gruppe gefiltert
// werden, wer mehrere Gruppen leitet, bekommt sonst Zeilen aus allen. null bei Fehler.
export async function fetchFeedbackForAthletes(ids) {
  const liste = [...new Set((ids || []).filter(Boolean))];
  if (!liste.length) return [];
  const { data, error } = await supabase
    .from('feedback_entries')
    .select('*')
    .in('athlete_id', liste)
    .is('deleted_at', null)
    .order('given_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) { console.warn('gruppen-feedback fetch fehlgeschlagen:', error.message); return null; }
  return data || [];
}

// =============================================================
// „Schon gesehen" — je NUTZER, nicht je Gerät
// =============================================================
//
// Ruben am 15.12.2026: „wenn es der eine Leiter schon gesehen hat, der andere
// nicht, dann zeigt sie ihm immer noch neue Sachen an." Deshalb liegt der
// Merker in der Datenbank an `auth.uid()` und nicht in localStorage — sonst
// wäre er am zweiten Gerät weg und für den zweiten Leiter falsch.
//
// `scope` ist 'group:<id>' oder 'athlete:<id>'. null bei Fehler — sonst sähe es wie der
// erste Besuch aus, und der Merker spränge ungelesen auf jetzt.

export async function fetchFeedbackSeen(scopes) {
  const liste = [...new Set((scopes || []).filter(Boolean))];
  if (!liste.length) return {};
  const { data, error } = await supabase
    .from('feedback_seen').select('scope,seen_at').in('scope', liste);
  if (error) { console.warn('gesehen laden:', error.message); return null; }
  const map = {};
  for (const z of data || []) map[z.scope] = z.seen_at;
  return map;
}

/** Merkt sich: bis hierhin ist alles gesehen. `bis` ist ein ISO-Zeitpunkt. */
export async function markFeedbackSeen(scope, bis = null) {
  if (!scope) return { error: null };
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const { error } = await supabase.from('feedback_seen')
    .upsert({ user_id: user.id, scope, seen_at: bis || new Date().toISOString() },
            { onConflict: 'user_id,scope' });
  if (error) console.warn('gesehen merken:', error.message);
  return { error };
}

// Verbietet die Datenbank etwas, kommt kein Fehler, sondern es trifft keine Zeile. Bis
// 24.12.2026 sah das bei Gruppen, Mitgliedern und Einladungen aus wie gelungen.
const getroffen = async (abfrage) => {
  const { data, error } = await abfrage.select('id');
  return { error: error || (data?.length ? null : { code: 'keine-zeile' }) };
};

// =============================================================
// GRUPPEN — Lehrgang, Kader, Verein: eine LISTE VON MENSCHEN.
// Nicht das „Team" (athletes.type='team'), das selbst ein Programm fährt.
// Beitritt gibt NUR die Rückmeldungen frei (share='feedback').
// =============================================================

// OHNE `join_code`: jedes Mitglied konnte ihn sonst über die Schnittstelle
// lesen und damit Fremde in die Gruppe holen. Die Leitung holt ihn über
// `fetchGroupJoinCode`.
const GROUP_COLS = 'id, name, kind, created_by, note, created_at';
const GROUP_MEMBER_COLS = 'id, group_id, user_id, athlete_id, role, share, joined_at';

// null bei Fehler.
export async function fetchGroups() {
  const { data, error } = await supabase
    .from('groups').select(GROUP_COLS).is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) { console.warn('groups fetch fehlgeschlagen:', error.message); return null; }
  return data || [];
}

/** Die Gruppen, in denen ich bin. `fetchGroups` gibt einem Admin alle: gut für Namen, falsch für
 *  Listen. null bei Fehler. `mitglieder` darf auch noch unterwegs sein. */
export async function fetchMyGroups(alle = null, mitglieder = null) {
  const ich = currentUserId();
  const [g, m, profile] = await Promise.all([
    alle || fetchGroups(),
    mitglieder || fetchGroupMembers(),
    ich ? supabase.from('athletes').select('id, auth_user_id').eq('auth_user_id', ich) : { data: [] },
  ]);
  if (!g || !m || profile.error) return null;
  return meineGruppen(g, m, ich, profile.data);
}

// =============================================================
// ROLLEN — zwei Schalter statt einer Auswahl
// =============================================================
// Bis 17.12.2026 wurde die Rolle einmal bei der Anmeldung gewählt und ließ sich
// danach nie wieder ändern, obwohl die Schreibregel der Tabelle sie längst
// freigibt ('athlete' und 'coach', nur 'admin' ist gesperrt). Dabei sind es
// zwei Fragen, die nichts miteinander zu tun haben — ob ich selbst fahre, und
// ob ich andere betreue. Beide Zustände stehen schon in der Datenbank, es
// brauchte keine neue Spalte:
//   „Ich fahre selbst"   = es gibt einen athletes-Eintrag mit meinem Konto
//   „Ich betreue andere" = profiles.role steht auf 'coach'

/// Setzt „Ich betreue andere". Öffnet bzw. schließt serverseitig das Anlegen
/// fremder Sportler (`is_coach()` in der Schreibregel von `athletes`).
export async function setzeBetreueAndere(an) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: new Error('nicht angemeldet') };
  const { error } = await supabase.from('profiles')
    .update({ role: an ? 'coach' : 'athlete' }).eq('id', user.id);
  return { error };
}

/// Legt mir ein eigenes Sportlerprofil an. Muss über eine Datenbank-Funktion
/// laufen: die Schreibregel von `athletes` erlaubt nur FREMDE Sportler
/// (created_by_coach_id = ich) — einen Eintrag mit auth_user_id = ich durfte
/// bisher allein der Registrierungs-Auslöser setzen, und nur bei 'athlete'.
export async function sportlerprofilAnlegen() {
  const { data, error } = await supabase.rpc('mein_sportlerprofil_anlegen');
  if (error) return { id: null, error };
  return { id: data || null, error: null };
}

/// Gibt mein eigenes Sportlerprofil wieder ab — aber nur ein LEERES. An
/// `athletes` hängen zwölf Fremdschlüssel, zehn davon mit CASCADE: ein
/// unbedachtes Löschen risse Trainings, Wettkämpfe und Rückmeldungen mit
/// (13.12. schon einmal passiert). Antwort: 'ok' | 'keins' | 'nicht_leer:<n>'.
export async function sportlerprofilEntfernen() {
  const { data, error } = await supabase.rpc('mein_sportlerprofil_entfernen');
  if (error) return 'fehler';
  return data || 'fehler';
}

// =============================================================
// GRUNDÜBUNGEN — die Ebene über dem Reglement
// =============================================================
// „Drehsprung" meint keine einzelne Übungsnummer, sondern alle fünfzehn
// Varianten. Rückmeldungen hängen oft daran statt an einer Nummer: von 173
// Einträgen 54 an einer Grundübung und nur 3 an einer Übungsnummer.

/// Die Grundübungen selbst — für den Picker. null bei Fehler.
export async function fetchBaseExercises() {
  const { data, error } = await supabase
    .from('base_exercises')
    // `aliases`: gebräuchliche Namen. „Lenkerdrehung" steht in keinem
    // Reglement — es ist das, was die Fahrer sagen (Ruben, 18.12.2026).
    .select('code, name_de, name_en, name_fr, discipline, kind, aliases')
    .order('name_de');
  if (error) { console.warn('base_exercises:', error.message); return null; }
  return data || [];
}

/// Übungsnummer → Grundübung. 712 Zeilen, einmal geladen; danach braucht
/// keine Ansicht mehr dafür ins Netz.
export async function fetchBaseMembers() {
  const { data, error } = await supabase
    .from('base_exercise_members')
    .select('base_code, uci_code');
  if (error) { console.warn('base_exercise_members:', error.message); return {}; }
  const karte = {};
  for (const r of data || []) {
    if (r.uci_code && r.base_code) karte[String(r.uci_code).toLowerCase()] = r.base_code;
  }
  return karte;
}

/// Namen, deren Zuordnung keine Entscheidung ist (Name wortgleich mit einer
/// Grundübung oder einer Reglement-Übung). Zugeordnet wird nichts von selbst
/// — die App zeigt die Liste und lässt EINMAL bestätigen.
export async function fetchEindeutigeZuordnungen() {
  const { data, error } = await supabase.rpc('eindeutige_zuordnungen');
  if (error) { console.warn('eindeutige_zuordnungen:', error.message); return []; }
  return data || [];
}

/// Gibt es zu meinem Namen schon einen Sportler-Eintrag OHNE Konto?
///
/// Gegen den Fall Romy Fleischer (28.08.2026): morgens legte jemand den
/// Eintrag an, abends meldete sie sich selbst an — und die Datenbank legte
/// stillschweigend einen zweiten an. Ihre 418 Trainings landeten im neuen,
/// die alten Bögen blieben im alten liegen.
///
/// Die Datenbank nimmt den Namen aus dem eigenen Profil, nicht aus einem
/// Parameter, und antwortet nur mit ja/nein — so lässt sich das nicht als
/// Suche nach fremden Sportlern missbrauchen.
export async function namensgleicherSportlerOhneKonto() {
  const { data, error } = await supabase.rpc('namensgleicher_sportler_ohne_konto');
  if (error) return false;
  return data === true;
}

/// Der Beitritts-Code einer Gruppe — die Datenbank gibt ihn nur der Leitung.
/// Getrennt von `fetchGroups`, weil die Spalte dort nicht mehr lesbar ist.
export async function fetchGroupJoinCode(groupId) {
  const { data, error } = await supabase.rpc('group_join_code', { gid: groupId });
  if (error) return null;
  return data || null;
}

/// Die Codes ALLER eigenen Sportler auf einmal — die Liste zeigt sie an jeder
/// Zeile, einzeln nachladen wären so viele Anfragen wie Sportler.
/// Gibt ein Objekt `{ athleteId: { claim_code, join_code } }` zurück.
export async function fetchMyAthleteCodes() {
  const { data, error } = await supabase.rpc('my_athlete_codes');
  if (error) { console.warn('athlete codes:', error.message); return {}; }
  const out = {};
  for (const r of (data || [])) {
    out[r.athlete_id] = { claim_code: r.claim_code || null, join_code: r.join_code || null };
  }
  return out;
}

/// Einlöse- und Beitritts-Code eines Sportlers — nur für den, dem der Eintrag
/// gehört. Ebenfalls getrennt, aus demselben Grund.
export async function fetchAthleteCodes(athleteId) {
  const { data, error } = await supabase.rpc('athlete_codes', { aid: athleteId });
  if (error) return { claim_code: null, join_code: null };
  const r = Array.isArray(data) ? data[0] : data;
  return { claim_code: r?.claim_code || null, join_code: r?.join_code || null };
}

// null bei Fehler.
export async function fetchGroupMembers() {
  const { data, error } = await supabase
    .from('group_members').select(GROUP_MEMBER_COLS).order('joined_at', { ascending: true });
  if (error) { console.warn('group_members fetch fehlgeschlagen:', error.message); return null; }
  return data || [];
}

// Legt die Gruppe an, trägt den Gründer als Leitung ein und erzeugt den Code.
export async function createGroup({ name, kind = 'lehrgang' }) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { code: 'eingabe', message: 'Nicht angemeldet' } };
  const sauber = (name || '').trim();
  if (!sauber) return { error: { code: 'eingabe', message: 'Name fehlt' } };
  const { data: g, error } = await supabase
    .from('groups').insert({ name: sauber, kind, created_by: user.id }).select(GROUP_COLS).single();
  if (error) return { error };
  const { data: me } = await supabase
    .from('athletes').select('id').eq('auth_user_id', user.id).limit(1).maybeSingle();
  const { error: memErr } = await supabase.from('group_members').insert({
    group_id: g.id, user_id: user.id, athlete_id: me?.id || null,
    role: 'leiter', share: 'feedback', added_by: user.id,
  });
  if (memErr) console.warn('Leitung-Zuordnung fehlgeschlagen:', memErr.message);
  const code = await regenerateGroupCode(g.id);
  return { data: { ...g, join_code: code.data || null } };
}

export const updateGroup = (id, fields) => getroffen(supabase.from('groups').update(fields).eq('id', id));

// Papierkorb statt endgültig — wie überall sonst (30 Tage).
export const deleteGroup = (id) => updateGroup(id, { deleted_at: new Date().toISOString() });

export async function regenerateGroupCode(groupId) {
  const { data, error } = await supabase.rpc('regenerate_group_code', { gid: groupId });
  if (error) console.warn('regenerate_group_code fehlgeschlagen:', error.message);
  return { data, error };
}

// `chosenAthlete`: unter welchem eigenen Sportlerprofil man in der Gruppe
// erscheint. Bis 10.12.2026 hat die Datenbank das selbst geraten („limit 1"),
// und wer keins hatte, wurde stilles Mitglied ohne Profil — und bekam nie eine
// Rückmeldung. Die App fragt jetzt vorher.
// Ohne Profil entsteht deshalb vorher eins (`group.joinNoProfile` verspricht es), aber erst,
// wenn feststeht, dass es die Gruppe gibt.
export async function joinGroupByCode(code, chosenAthlete = null) {
  const normalized = (code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let athlet = chosenAthlete;
  if (!athlet) {
    const g = await groupByCode(normalized);
    if (g.status === 'ohne_netz') return { error: { message: '' } };
    if (g.status === 'gesperrt') return { error: { code: 'P0001', message: 'Zu viele falsche Versuche' } };
    if (!['offen', 'schon_dabei'].includes(g.status)) return { error: { code: 'P0001', message: 'Code unbekannt' } };
    const neu = await createMyAthleteProfile();
    if (neu.error) return neu;
    athlet = neu.data.id;
  }
  const { data, error } = await supabase.rpc('join_group', { input_code: normalized, chosen_athlete: athlet });
  return { data, error };
}

// =============================================================
// GRUPPEN-EINLADUNGEN — gezielt per E-Mail, mit eigenem Token.
// Der Beitritts-Code bleibt daneben bestehen: er ist für den Raum, in dem
// fünfzehn Leute sitzen. Die Einladung ist für die, die nicht da sind.
// =============================================================

/// Legt Einladungen an UND verschickt die Mails. Beides in der Edge-Function,
/// weil der Resend-Schlüssel nicht in den Browser gehört.
export async function sendGroupInvites(groupId, emails, role = 'sportler') {
  const { data, error } = await supabase.functions.invoke('send-group-invite', {
    body: { groupId, emails, role },
  });
  if (error) {
    // Die Function antwortet bei fehlenden Rechten mit 403 und einem Grund im
    // Rumpf; ohne das Auslesen stünde dort nur „Edge Function returned a
    // non-2xx status code".
    if (error.name === 'FunctionsFetchError') return { error: { message: 'fb.offline' } };
    let grund = 'group.changeFailed';
    try { grund = (await error.context?.json())?.error || grund; } catch { /* egal */ }
    return { error: { message: grund } };
  }
  return { data };
}

/// Offene und erledigte Einladungen einer Gruppe — nur die Leitung sieht sie.
export async function fetchGroupInvites(groupId) {
  const { data, error } = await supabase
    .from('group_invites')
    .select('id, email, role, created_at, expires_at, accepted_at, revoked_at')
    .eq('group_id', groupId)
    .order('created_at', { ascending: false });
  if (error) { console.warn('group_invites fetch:', error.message); return []; }
  return data || [];
}

/// Zurückziehen statt löschen: die Zeile bleibt als Spur, der Token wird tot.
export const revokeGroupInvite = (id) =>
  getroffen(supabase.from('group_invites').update({ revoked_at: new Date().toISOString() }).eq('id', id));

/// Was auf der Annahme-Seite stehen darf — auch ohne Anmeldung abrufbar, weil
/// die Seite schon etwas zeigen soll, bevor man sich anmeldet. Der Token ist
/// die Berechtigung, nicht die Adresse.
export async function groupInviteInfo(token) {
  const { data, error } = await supabase.rpc('group_invite_info', { tok: token });
  // Ließ sich gerade nicht nachsehen: das ist nicht dasselbe wie „kennen wir nicht“.
  if (keineVerbindung(error)) return { data: { status: 'ohne_netz' } };
  if (error) return { error };
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) return { data: { status: 'unbekannt' } };
  return {
    data: {
      group: r.out_group, email: r.out_email, role: r.out_role,
      inviter: r.out_inviter, status: r.out_status,
    },
  };
}

/// Was hinter einem Gruppen-Link steht — Name und Mitgliederzahl, mehr nicht.
/// Auch ohne Anmeldung abrufbar, damit die Seite etwas zeigen kann, bevor man
/// sich anmeldet.
export async function groupByCode(code) {
  const { data, error } = await supabase.rpc('group_by_code', { input_code: code });
  if (error) return { status: keineVerbindung(error) ? 'ohne_netz' : 'unbekannt' };
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) return { status: 'unbekannt' };
  return { group: r.out_name, members: r.out_members, status: r.out_status };
}

export async function acceptGroupInvite(token, chosenAthlete = null) {
  const { data, error } = await supabase.rpc('accept_group_invite', {
    tok: token, chosen_athlete: chosenAthlete,
  });
  return { data, error };
}

/// Die eigenen Sportlerprofile — das, was beim Beitritt zur Wahl steht.
/// Fremde Sportler eines Trainers gehören NICHT dazu: in der Gruppe erscheint
/// man selbst, nicht jemand, den man betreut.
///
/// Zweier-Paare schon. Ein Zweier ist hier kein Konto, sondern eine
/// `athletes`-Zeile mit `type = 'team'` — an der hängt niemandes Konto. Ohne
/// diesen Zweig konnte ein Paar einem Lehrgang gar nicht beitreten und tauchte
/// in der Auswahl nicht auf. Dieselbe Regel steht in der Datenbank als
/// `beitritts_profil(id)` — hier die Anzeige, dort der Riegel. null bei Fehler.
export async function fetchMyAthleteProfiles() {
  const { data: { user } } = await angemeldet();
  if (!user) return [];
  const { data, error } = await supabase
    .from('athletes').select('id, name, last_name, type, created_by_coach_id, auth_user_id, created_at')
    .or(`auth_user_id.eq.${user.id},and(type.eq.team,created_by_coach_id.eq.${user.id})`)
    .order('created_at', { ascending: true });
  if (error) { console.warn('eigene Profile:', error.message); return null; }
  const eigene = (data || []).filter(a => a.auth_user_id === user.id).map(a => a.id);
  // Teams, in denen der eigene Eintrag Mitglied ist — die holt die Abfrage oben
  // nicht, weil die Zugehörigkeit in `team_members` steht.
  let teams = [];
  if (eigene.length) {
    const { data: tm } = await supabase
      .from('team_members').select('team_id').in('athlete_id', eigene);
    const ids = [...new Set((tm || []).map(r => r.team_id))]
      .filter(id => !(data || []).some(a => a.id === id));
    if (ids.length) {
      const { data: extra } = await supabase
        .from('athletes').select('id, name, last_name, type, created_by_coach_id, auth_user_id, created_at')
        .in('id', ids);
      teams = extra || [];
    }
  }
  return [...(data || []), ...teams];
}

/// Mein eigenes Sportlerprofil für den Gruppen-Beitritt: das vorhandene, sonst ein neues. Angelegt
/// wird über die Datenbank-Funktion, die gibt zweimal dasselbe zurück; ein direktes Einfügen lehnt
/// die Datenbank bei der Rolle Sportler ab. Der Name kommt aus dem Konto. Der hier getippte ersetzt
/// ihn nur, wenn das Profil gerade erst entstanden ist.
export async function createMyAthleteProfile(firstName = '', lastName = '') {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { code: 'abgemeldet', message: 'Nicht angemeldet' } };
  const { data: da, error: e1 } = await supabase.from('athletes').select('id').eq('auth_user_id', user.id).limit(1);
  if (e1) return { error: e1 };
  if (da.length) return { data: da[0] };
  const { id, error } = await sportlerprofilAnlegen();
  if (error) return { error };
  const namen = Object.fromEntries(Object.entries({ name: firstName, last_name: lastName })
    .map(([k, v]) => [k, (v || '').trim()]).filter(([, v]) => v));
  // Scheitert das, steht das Profil trotzdem da, mit dem Namen aus dem Konto.
  if (Object.keys(namen).length) await supabase.from('athletes').update(namen).eq('id', id);
  return { data: { id } };
}

export const removeGroupMember = (memberId) => getroffen(supabase.from('group_members').delete().eq('id', memberId));

export const setGroupMemberRole = (memberId, role) => getroffen(supabase.from('group_members').update({ role }).eq('id', memberId));

// Ein Mitglied in eine andere Gruppe verschieben — der Aufstieg in den Kader.
//
// Es ist ein einziges UPDATE auf `group_id`, und das ist Absicht: Die
// Rückmeldungen hängen am Sportler, nicht an der Gruppe, also bleiben sie von
// selbst erhalten. Wer stattdessen entfernt und neu aufnimmt, riskiert eine
// Lücke zwischen beidem.
//
// Die Berechtigung prüft die Datenbank in BEIDE Richtungen: die Regel
// `group_members_update` verlangt manages_group für die alte Gruppe (USING)
// und für die neue (WITH CHECK). Wer nur eine von beiden leitet, kommt nicht
// durch — hier nichts nachbauen.
export const moveGroupMember = (memberId, targetGroupId) =>
  getroffen(supabase.from('group_members').update({ group_id: targetGroupId }).eq('id', memberId));

// Namen der Mitglieder: RLS gibt Leitung/Trainern genau diese Zeilen frei. null bei Fehler.
export async function fetchAthleteNames(ids) {
  const liste = [...new Set((ids || []).filter(Boolean))];
  if (!liste.length) return {};
  const { data, error } = await supabase
    .from('athletes').select('id, name, last_name').in('id', liste);
  if (error) { console.warn('athlete names fehlgeschlagen:', error.message); return null; }
  const out = {};
  for (const a of (data || [])) {
    const n = [a.name, a.last_name].filter(Boolean).join(' ').trim();
    if (n) out[a.id] = n;   // wie unten: ein leerer Name ist keiner
  }
  return out;
}

/// Namen der Mitglieder EINER Gruppe. Die Sportlerzeilen fremder Leute darf
/// eine Leitung nicht lesen — RLS kennt dort keine Gruppen, und in der Zeile
/// stünden auch Einlöse- und Beitritts-Code. Deshalb eine Funktion, die nur
/// Namen herausgibt. Nur die Leitung bekommt etwas zurück. null bei Fehler, sonst
/// { namen, ohneNachname } (siehe namenAusZeilen in gruppen.js).
export async function fetchGroupMemberNames(groupId) {
  if (!groupId) return namenAusZeilen([]);
  const { data, error } = await supabase.rpc('group_member_names', { gid: groupId });
  if (error) { console.warn('group member names fehlgeschlagen:', error.message); return null; }
  return namenAusZeilen(data);
}

/// Trägt einen FEHLENDEN Nachnamen nach.
///
/// Geht bewusst über eine eigene Datenbank-Funktion statt über ein Update auf
/// `athletes`: Die Zugriffsregel dort lässt nur den Sportler selbst, den
/// anlegenden Trainer und Admins ran, und das soll so bleiben. Die Funktion
/// ist die eng gezogene Ausnahme — nur die Leitung einer gemeinsamen Gruppe,
/// nur wenn das Feld leer ist, nichts anderes am Profil.
export async function setMemberLastName(athleteId, lastName) {
  const { error } = await supabase.rpc('set_member_last_name', {
    aid: athleteId, nachname: lastName,
  });
  return { error };
}

// =============================================================
// ÜBUNGSNAMEN ZUORDNEN
//
// 170 der 173 Rückmeldungen tragen keine Übungsnummer — sie kamen aus Dieters
// Liste, in der die Übung als freier Text stand. Die Hälfte davon scheitert
// nicht an Tippfehlern, sondern an einer fehlenden Ebene: Der Trainer schreibt
// „Lenkerhandstand", das Reglement kennt vier Nummern dafür (HR./R./S/8).
//
// Deshalb schlägt die Datenbank vor und der Trainer entscheidet — nie
// umgekehrt. „Schultersitz" und „Schulterstand" liegen bei über 95 %
// Ähnlichkeit und sind zwei verschiedene Übungen.
// =============================================================

/// Offene Namen, nach Häufigkeit. Die Liste, die abgearbeitet wird. null bei Fehler.
export async function fetchOpenExerciseNames() {
  const { data, error } = await supabase.rpc('open_exercise_names');
  if (error) { console.warn('offene Namen:', error.message); return null; }
  return data || [];
}

/// Ein paar echte Rückmeldungen zu einem offenen Namen — als Beleg beim
/// Zuordnen. Ruben am 15.12.2026: „Das Übungszuordnen ist zu undurchsichtig."
/// Der Hauptgrund: Man sah nur ein Wort wie „Steuerohrsteiger Dreh." und
/// sollte daraus eine Übungsnummer wählen. Mit dem Fehlerbild daneben
/// („Auslösen nicht effektiv …") ist meist sofort klar, welche gemeint ist.
///
/// Bewusst OHNE Join auf die Sportler: der Name hilft bei der Erkennung
/// nicht, der Satz schon — und ein Join mehr ist ein Fehler mehr.
export async function fetchFeedbackSamplesForName(name, grenze = 3) {
  if (!name) return [];
  const { data, error } = await supabase
    .from('feedback_entries')
    .select('id,fehlerbild,handlungsanweisung,given_on,created_at')
    .eq('exercise_name', name)
    .is('deleted_at', null)
    .order('given_on', { ascending: false })
    .limit(grenze);
  if (error) { console.warn('Beispiele:', error.message); return []; }
  return data || [];
}

/// Kandidaten zu einem geschriebenen Namen. `disziplin` null = alle.
export async function suggestExerciseForName(name, disziplin = null) {
  const { data, error } = await supabase.rpc('suggest_exercise_for_name', {
    suchname: name, disziplin,
  });
  if (error) { console.warn('Vorschläge:', error.message); return []; }
  return data || [];
}

/// Schreibt die Entscheidung für ALLE Rückmeldungen mit diesem Namen.
/// Gibt die Anzahl der geänderten Einträge zurück.
export async function assignExerciseToName(name, art, code) {
  const { data, error } = await supabase.rpc('assign_exercise_to_name', {
    der_name: name, art, ziel_code: code,
  });
  if (error) return { error: { message: error.message } };
  return { count: data ?? 0 };
}

// =============================================================
// ZIELE — „90 % bis Januar", je Sportler UND Übung.
// Eigene Tabelle statt exercises.target_rate: die alte Spalte hängt an der
// Übung, ein Trainer mit sechs Sportlern bräuchte sechs verschiedene Ziele für
// dieselbe Übung. Lesen über can_access_athlete, Schreiben nur über
// can_manage_athlete (siehe Migration vom 28.11.2026).
// =============================================================

/// null = Laden gescheitert, nicht „keine Ziele".
export async function fetchGoals(athleteId) {
  if (!athleteId) return [];
  const { data, error } = await supabase
    .from('goals').select('*')
    .eq('athlete_id', athleteId)
    .is('deleted_at', null)
    .order('due_date', { ascending: true });
  if (error) { console.warn('Ziele laden fehlgeschlagen:', error.message); return null; }
  return data || [];
}

/// `vorher` = das Ziel, wie es beim Öffnen war: dann geht nur hinaus, was hier geändert
/// wurde. Das andere Gerät kann inzwischen etwas anderes daran geändert haben.
export async function saveGoal(goal, vorher) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const felder = {
    athlete_id: goal.athlete_id, exercise_id: goal.exercise_id,
    stage: goal.stage || 'einzeln', target_rate: goal.target_rate, due_date: goal.due_date,
    counting: goal.counting || 'strict', rope: goal.rope ?? null,
    note: goal.note || null, start_rate: goal.start_rate ?? null,
  };
  if (goal.created_at) felder.created_at = goal.created_at;
  if ('achieved_at' in goal) felder.achieved_at = goal.achieved_at;
  if (goal.id) {
    // Woanders gelöscht und hier geändert: wer es ändert, will es behalten (wie beim Training).
    const { data, error } = await supabase.from('goals').update({ ...zielAenderung(felder, vorher), deleted_at: null }).eq('id', goal.id).select().single();
    return { data, error };
  }
  const { data, error } = await supabase
    .from('goals').insert({ ...felder, owner_id: user.id }).select().single();
  return { data, error };
}

export async function deleteGoal(id) {
  const { error } = await supabase.from('goals').update({ deleted_at: new Date().toISOString() }).eq('id', id);
  return { error };
}

/** Ziele und Trainings einer doppelten Übung an die verbliebene hängen, auch was im Papierkorb
 *  liegt. Mit Fehler muss die alte stehen bleiben. Parität zu iOS `haengeUm`. */
export async function haengeUebungUm(alt, neu) {
  for (const tabelle of ['goals', 'sessions']) {
    const { error } = await supabase.from(tabelle).update({ exercise_id: neu }).eq('exercise_id', alt);
    if (error) return { error };
    // Zeilen, die wir nicht ändern dürfen, überspringt der Server ohne Fehler.
    const { data, error: e2 } = await supabase.from(tabelle).select('id').eq('exercise_id', alt).limit(1);
    if (e2 || data.length) return { error: e2 || NICHT_GEFUNDEN };
  }
  return { error: null };
}

/// Einmalig beim ersten Erreichen — danach bleibt das Ziel stehen, statt zu verschwinden.
/// Nur solange es noch DASSELBE Ziel ist, sonst gälte ein inzwischen höheres als erreicht.
/// Keine Zeile getroffen = woanders geändert, gelöscht oder schon erreicht, neu laden.
export async function markGoalAchieved(goal, am) {
  let b = supabase.from('goals').update({ achieved_at: am }).eq('id', goal.id).is('achieved_at', null).is('deleted_at', null);
  for (const k of ZIEL_MERKMALE) b = k === 'rope' ? b.is(k, goal[k] ?? null) : b.eq(k, goal[k]);
  const { data, error } = await b.select().maybeSingle();
  return { data, error };
}

// KI-Zusammenfassung der Feedbacks zu einer Übung. items = [{fehlerbild, handlungsanweisung}].
// Gibt { summary } oder null bei Fehler.
/// `scope`: 'uebung' (Vorgabe) fasst die Einträge EINER Übung zusammen,
/// 'sportler' die eines Menschen über alle Übungen — dann trägt jeder Eintrag
/// seine Übung mit (`uebung`), sonst kann das Modell kein Muster benennen, und
/// `exercise` ist der Name des Sportlers.
// `perspektive`: 'selbst' = der Sportler liest mit, 'trainer' = eine Leitung
// schaut auf jemand anderen. Ohne das stand auf der Seite eines Mitglieds
// „du musst deine Schultern …" — gemeint war aber das Mitglied, nicht der
// Leser. Die beiden Sichten gehen auseinander.
export async function summarizeFeedback(exercise, items, scope = 'uebung', perspektive = 'selbst') {
  if (!kiErlaubt()) return null;
  try {
    const { data, error } = await supabase.functions.invoke('summarize-feedback', {
      body: { exercise, items, scope, perspektive }
    });
    if (error) { console.warn('summarize-feedback fehlgeschlagen:', error.message); return null; }
    return data || null;
  } catch (e) {
    console.warn('summarize-feedback Ausnahme:', e?.message); return null;
  }
}

// =============================================================
// TEAMS — ein Team ist eine athletes-Zeile mit type='team' (eigenes
// Trainings-Subjekt). team_members verknüpft echte Accounts damit.
// =============================================================

// Alle Mitgliedschaften, die ich sehen darf (RLS filtert auf meine Teams). null bei Fehler.
export async function fetchTeamMembers() {
  const { data, error } = await supabase
    .from('team_members')
    .select('team_id, athlete_id, role, added_by, created_at');
  if (error) {
    console.warn('team_members fetch fehlgeschlagen:', error.message);
    return null;
  }
  return data || [];
}

// Legt ein Team-Subjekt an und fügt den Ersteller (falls er einen eigenen
// Athleten-Eintrag hat) direkt als Captain hinzu.
export async function createTeam({ name, discipline = '', club = '' }) {
  const { data: { user } } = await angemeldet();
  if (!user) return { error: { message: 'Nicht angemeldet' } };
  const { data: team, error } = await supabase
    .from('athletes')
    .insert({
      name,
      type: 'team',
      discipline: discipline || '',
      notes: club || '',
      created_by_coach_id: user.id
    })
    .select()
    .single();
  if (error) return { error };
  // Ersteller als Captain (nur wenn er selbst einen Athleten-Eintrag hat)
  const { data: me } = await supabase
    .from('athletes').select('id').eq('auth_user_id', user.id).limit(1).maybeSingle();
  if (me?.id) {
    const { error: memErr } = await supabase
      .from('team_members')
      .insert({ team_id: team.id, athlete_id: me.id, role: 'captain', added_by: user.id });
    if (memErr) console.warn('Captain-Zuordnung fehlgeschlagen:', memErr.message);
  }
  return { data: team };
}

export async function updateTeam(id, fields) {
  const { data, error } = await supabase
    .from('athletes').update(fields).eq('id', id).select().single();
  return { data, error };
}

export async function addTeamMember(teamId, athleteId, role = 'member') {
  const { data: { user } } = await angemeldet();
  const { data, error } = await supabase
    .from('team_members')
    .insert({ team_id: teamId, athlete_id: athleteId, role, added_by: user?.id || null })
    .select()
    .single();
  return { data, error };
}

export async function removeTeamMember(teamId, athleteId) {
  const { error } = await supabase
    .from('team_members').delete().eq('team_id', teamId).eq('athlete_id', athleteId);
  return { error };
}

// Selbstlernende Vereinsliste: lädt von Nutzern eingegebene Vereine, die oft
// genug genannt wurden (>= minCount), als Vorschläge für alle.
export async function fetchClubs(minCount = 2) {
  const { data, error } = await supabase
    .from('clubs')
    .select('name, country, usage_count')
    .gte('usage_count', minCount)
    .order('usage_count', { ascending: false })
    .limit(1000);
  if (error) { console.warn('clubs fetch fehlgeschlagen:', error.message); return []; }
  return data || [];
}

// KI-Abgleich eines neuen Vereinsnamens (Tippfehler/Dublette/Schreibweise).
// candidates = kleine Liste bekannter Namen zur Dubletten-Erkennung.
// Gibt { canonical, country, isClub, duplicateOf } oder null bei Fehler.
async function normalizeClub(name, candidates = []) {
  if (!kiErlaubt()) return null;
  try {
    const { data, error } = await supabase.functions.invoke('normalize-club', {
      body: { name, candidates }
    });
    if (error) { console.warn('normalize-club fehlgeschlagen:', error.message); return null; }
    return data || null;
  } catch (e) {
    console.warn('normalize-club Ausnahme:', e?.message); return null;
  }
}

// Registriert einen eingegebenen Verein (Crowdsource). p_norm wird im Client
// mit normClub() berechnet (gleiche Normalisierung wie die Vorschlagssuche).
export async function registerClub(name, norm, country = '') {
  if (!name || !norm) return { data: null };
  const { data, error } = await supabase.rpc('register_club', {
    p_name: name, p_norm: norm, p_country: country
  });
  if (error) console.warn('register_club fehlgeschlagen:', error.message);
  return { data, error };
}

// Einen eingegebenen Verein erfassen: bekannte Vereine nur hochzählen, neue
// erst per KI normalisieren (Tippfehler/Dublette/Land), dann registrieren.
// knownNames = kuratierte + bereits bekannte Namen (für Dubletten-Abgleich).
export async function recordClubEntry(name, knownNames = []) {
  const clean = (name || '').trim();
  const norm = normClub(clean);
  if (!clean || !norm) return;
  const knownSet = new Set((knownNames || []).map(normClub));
  if (knownSet.has(norm)) { await registerClub(clean, norm); return; }
  let finalName = clean, country = '';
  try {
    const res = await normalizeClub(clean, (knownNames || []).slice(0, 40));
    if (res?.duplicateOf) finalName = res.duplicateOf;
    else if (res?.canonical) { finalName = res.canonical; country = res.country || ''; }
  } catch { /* KI optional */ }
  await registerClub(finalName, normClub(finalName), country);
}

// Beitritt per Code (Self-Join). Gibt { data: teamId } oder { error }.
export async function joinTeamByCode(code) {
  const normalized = (code || '').toUpperCase().replace(/[\s-]/g, '');
  const { data, error } = await supabase.rpc('join_team', { input_code: normalized });
  return { data, error };
}

// (Re)generiert den Beitritts-Code eines Teams (nur Verwalter). Gibt Code zurück.
export async function regenerateTeamJoinCode(teamId) {
  const { data, error } = await supabase.rpc('regenerate_team_join_code', { team_uuid: teamId });
  return { data, error };
}

export async function generateClaimCodeForAthlete(athleteId) {
  // Server-Funktion generiert den Code (vermeidet Race-Conditions bei Code-Kollisionen)
  const { data: codeData, error: rpcError } = await supabase.rpc('generate_claim_code');
  if (rpcError) return { error: rpcError };
  const { data, error } = await supabase
    .from('athletes')
    .update({ claim_code: codeData, claim_code_used_at: null })
    .eq('id', athleteId)
    .select()
    .single();
  return { data, error };
}

// Setzt den Claim-Code wieder zurück (z.B. wenn User den Code nicht mehr teilen will)
export async function clearClaimCodeForAthlete(athleteId) {
  const { data, error } = await supabase
    .from('athletes')
    .update({ claim_code: null })
    .eq('id', athleteId)
    .select()
    .single();
  return { data, error };
}

// =============================================================
// Sessions / Competitions / Programs / Exercises CRUD (Phase 9d-3)
// =============================================================

export async function fetchSessions() {
  // PostgREST liefert per Default höchstens 1000 Zeilen. Ohne Blättern kam nur
  // das jüngste Tausend ALLER Konten zurück — ein Admin mit vielen Sportlern
  // verlor dadurch die eigene Vorgeschichte: 448 eigene Trainings schrumpften
  // auf 102, und der Coach meldete „älteste Einheit Juli 2026", obwohl seit
  // Januar 2024 protokolliert wird. Also seitenweise lesen, bis Schluss ist.
  const PAGE = 1000;
  const all = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('sessions')
      .select('id, athlete_id, exercise_id, date, entries, notes, exercise_name, with_rope, rep_count, rep_counts, block_run_id, created_at, created_by')
      .is('deleted_at', null)
      .order('date', { ascending: false })
      .order('id', { ascending: false })   // stabile Reihenfolge: gleiche Daten sonst seitenübergreifend doppelt/fehlend
      .range(from, from + PAGE - 1);
    // null (NICHT []) bei Fehler → der Aufrufer behält den vorhandenen Stand,
    // statt die Liste zu leeren (Offline-View-Wipe-Bug, Offline Phase 2).
    if (error) { console.warn('Sessions fetch:', error.message); return null; }
    if (!Array.isArray(data) || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE) break;         // letzte Seite
  }
  return all;
}

// === Schreiben: der EINE Weg für Trainings, Wettkämpfe, Programme, Übungen ===
const TABELLE = { session: 'sessions', competition: 'competitions', program: 'programs', exercise: 'exercises', feedback: 'feedback_entries' };
const NICHT_GEFUNDEN = { code: 'P0002', message: 'Zeile nicht gefunden oder nicht änderbar' };

/**
 * Die Übung im Konto eines Sportlers, der ein eigenes hat: die vorhandene, sonst eine neue aus
 * dem Reglement oder den Grundübungen. Selbst schreiben darf dort nur er; für seine Trainer
 * macht es die Datenbank (supabase/migrations/20261224_uebung_fuer_sportler.sql).
 */
export async function uebungFuerSportler(athleteId, { uci_code, base_code }) {
  const { data, error, status } = await supabase.rpc('uebung_fuer_sportler',
    { p_athlete: athleteId, p_code: uci_code || null, p_base: uci_code ? null : base_code || null });
  // 42501 kommt auch ohne Anmeldung (dann mit 401). Nur 403 heißt: angemeldet, aber nicht sein Trainer.
  return { zeile: (Array.isArray(data) ? data[0] : data) || null, error, keinZugriff: status === 403 };
}

/**
 * Ein Paket gleichartiger Vorgänge aus der Warteschlange (lib/warteschlange.js).
 * upsert: ganze Zeilen mit eigener id, erneutes Senden legt nichts doppelt an.
 * update: in allen Zeilen dieselben Felder; holt Gelöschtes zurück. delete: Papierkorb.
 * basis, bogen, gesendet: siehe warteschlange.js — dann genau eine Zeile, frisch gelesen.
 * vermerke: bekommt bei Versuchen kurz vor dem Schreiben, was gleich dort steht.
 * frist: siehe mitZeitgrenze — ist sie vorbei, wird nach dem Lesen nichts mehr geschrieben.
 */
export async function schreibeZeilen(entity, action, rows, meineId, { basis, bogen, gesendet, vermerke, frist } = {}) {
  const tabelle = TABELLE[entity];
  const ids = rows.map(r => r.id);
  if (tabelle && (basis || bogen)) {
    const { data, error } = await supabase.from(tabelle).select(istVersuche(basis) ? 'entries, rep_counts' : basis ? 'blocks' : 'pdf_ref').eq('id', ids[0]).maybeSingle();
    if (error) return { error };   // nicht gelesen → nicht schreiben
    if (frist?.vorbei) return { error: { message: 'Zeit abgelaufen' } };
    const von = rows[0], stand = grundlage(data, { action, basis, gesendet });
    rows = [basis ? aufsetzen(data, { row: von, basis: stand }) : alsPaar(data, { row: von, bogen })];
    if (istVersuche(basis)) vermerke?.({ basis: stand, gesendet: { von: versucheVon(von), als: versucheVon(rows[0]), davor: versucheVon(data) } }, rows[0]);
  }
  if (tabelle && action === 'upsert') {
    // owner_id IMMER setzen — die Regeln für Programme und Übungen verlangen es,
    // und ohne gälte eine Übung als „gehört allen“.
    const zeilen = entity === 'program' || entity === 'exercise'
      ? rows.map(r => ({ ...r, owner_id: r.owner_id || meineId })) : rows;
    const { error } = await supabase.from(tabelle).upsert(zeilen, { onConflict: 'id' });
    return ohneProgramm(error, entity, rows, () => supabase.from(tabelle).upsert({ ...zeilen[0], program_id: null }, { onConflict: 'id' }));
  }
  if (tabelle && action === 'update') {
    const { id, ...geaendert } = rows[0];
    // Wer weiterzählt, was am iPhone inzwischen gelöscht wurde, will es behalten. Im
    // Papierkorb geändert gälten die Tipps als gesichert und wären trotzdem weg.
    const felder = { ...geaendert, deleted_at: null };
    const { data, error } = await supabase.from(tabelle).update(felder).in('id', ids).select('id');
    // Null Zeilen getroffen heißt: nichts gespeichert, und das ohne Fehler.
    if (!error && (data || []).length < ids.length) return { error: NICHT_GEFUNDEN };
    return ohneProgramm(error, entity, rows, () => supabase.from(tabelle).update({ ...felder, program_id: null }).eq('id', id));
  }
  if (tabelle && action === 'delete') {
    const { data, error } = await supabase.from(tabelle).update({ deleted_at: new Date().toISOString() }).in('id', ids).select('id');
    if (error || data.length === ids.length) return { error };
    // Nicht getroffen ist nur dann ein Fehler, wenn die Zeile noch dasteht.
    const { data: noch, error: e2 } = await supabase.from(tabelle).select('id').in('id', ids).is('deleted_at', null);
    return { error: e2 || (noch?.length ? NICHT_GEFUNDEN : null) };
  }
  return { error: { code: 'unbekannt', message: entity + ':' + action } };
}
// Das Programm zum Wettkampf fehlt: lieber der Wettkampf ohne Verknüpfung als gar
// nicht. Der Bogen trägt seine Übungen selbst.
async function ohneProgramm(error, entity, rows, nochmal) {
  if (error?.code !== '23503' || entity !== 'competition' || rows.length > 1 || !rows[0].program_id) return { error };
  return { error: (await nochmal()).error };
}

// === Competitions ===
export async function fetchCompetitions() {
  const { data, error } = await supabase
    .from('competitions')
    .select('id, athlete_id, program_id, name, date, location, host, start_nr, table1, table2, table3, table4, kampfgerichte, abzug_gesamt, t1_schwierigkeit, t2_schwierigkeit, pdf_ref, target_score, kind, created_at, created_by, rules_version')
    .is('deleted_at', null)
    .order('date', { ascending: false });
  if (error) { console.warn('Competitions fetch:', error.message); return null; }
  return data || [];
}
// === Programs ===
export async function fetchPrograms() {
  const { data, error } = await supabase
    .from('programs')
    .select('id, owner_id, athlete_id, name, discipline, age_class, exercises, blocks, created_at')
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) { console.warn('Programs fetch:', error.message); return null; }
  return data || [];
}
// === Block-Durchläufe ===
//
// Ein Block ist ein benannter Ausschnitt eines Programms (programs.blocks),
// ein Durchlauf eine Zeile hier. Spiegel von AppData.swift.
const BLOCK_RUN_COLS =
  'id, athlete_id, program_id, block_id, block_name, date, seconds, target_seconds, entries, ok, notes, created_at';

export async function fetchBlockRuns() {
  const { data, error } = await supabase
    .from('block_runs')
    .select(BLOCK_RUN_COLS)
    .is('deleted_at', null)
    .order('date', { ascending: false });
  // null (NICHT []) bei Fehler — der Aufrufer behält seinen Stand, statt die
  // Liste zu leeren (dieselbe Regel wie bei den Trainings).
  if (error) { console.warn('Block-Durchläufe:', error.message); return null; }
  return data || [];
}

/// Einen oder mehrere Durchläufe sichern — alle zusammen oder keinen.
///
/// Einzeln eingefügt blieb nach einem Netzabbruch die erste Hälfte stehen, und
/// der zweite Versuch legte sie noch einmal an. Steht eine Kennung schon in der
/// Tabelle, kam nur die Antwort nicht mehr durch: sie wird übersprungen.
/// nochmal: ein zweiter Anlauf. War der erste doch angekommen, gilt, was jetzt da steht.
export async function insertBlockRuns(runs, nochmal = false) {
  try {
    // Schon Vorhandenes überspringen, statt am Fehler 23505 das GANZE Paket zu
    // verlieren: kam die erste Antwort nicht an und tippt jemand einen Versuch
    // dazu, wäre genau dieser still verschwunden.
    const { error } = await supabase.from('block_runs')
      .upsert(runs, { onConflict: 'id', ignoreDuplicates: true });
    if (error || !nochmal) return { error };
    for (const { id, created_at, ...lauf } of runs) {
      const { error: e } = await supabase.from('block_runs').update(lauf).eq('id', id);
      if (e) return { error: e };
    }
    return { error: null };
  } catch (e) { return { error: e }; }
}

/// Einen Durchlauf entfernen — mitsamt den Versuchen, die er erzeugt hat.
/// Sonst bliebe in der Erfolgsquote stehen, was der Trainer gerade gelöscht hat.
export async function deleteBlockRun(id) {
  const jetzt = new Date().toISOString();
  const { error: e1 } = await supabase.from('sessions').update({ deleted_at: jetzt })
    .eq('block_run_id', id).is('deleted_at', null);   // früher einzeln Gelöschtes behält seine Zeit
  if (e1) return { error: e1 };
  const { error } = await supabase.from('block_runs').update({ deleted_at: jetzt }).eq('id', id);
  return { error };
}

// === Exercises ===
const UEBUNG_SPALTEN = 'id, owner_id, athlete_id, name, uci_code, base_code, uci_disc, points, active, category_mode, third_label, success_label, fail_label, default_series, target_rate, has_rope_variant, created_at, category_order';
/** Die aktiven Übungen eines Kontos für einen Sportler (leer: für das ganze Konto). */
export function aktiveUebungen(owner_id, athlete_id) {
  const a = supabase.from('exercises').select(UEBUNG_SPALTEN).eq('owner_id', owner_id).eq('active', true).is('deleted_at', null);
  return athlete_id ? a.eq('athlete_id', athlete_id) : a.is('athlete_id', null);
}
export const uebungMitId = (id) => supabase.from('exercises').select(UEBUNG_SPALTEN).eq('id', id).maybeSingle();
export async function fetchExercises() {
  const { data, error } = await supabase
    .from('exercises')
    .select(UEBUNG_SPALTEN)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });
  if (error) { console.warn('Exercises fetch:', error.message); return null; }
  return data || [];
}
// =============================================================
// Papierkorb / Soft-Delete (zuletzt gelöscht — 30 Tage)
// =============================================================
// Gelöschte Datensätze bekommen deleted_at gesetzt und werden aus den normalen
// Abfragen ausgeblendet (.is('deleted_at', null)). Hier holen wir genau diese
// „gelöschten" Einträge der letzten 30 Tage zum Wiederherstellen zurück.
export const TRASH_RETENTION_DAYS = 30;

/** Alles Gelöschte der letzten 30 Tage, das Jüngste zuerst. Arten und Zeiten schreibt die
 *  Ansicht in der Sprache der App. Scheitert auch nur eine der Listen, kommt null: „leer“ hieße,
 *  es gäbe nichts zurückzuholen.
 *  @param admin  Verwaltung: darf auch Ziele und Block-Läufe aller ihrer Sportler zurückholen */
export async function fetchTrash({ admin = false } = {}) {
  const ich = currentUserId();
  if (!ich) return null;   // ohne Konto ließe sich nicht sagen, was meins ist
  const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 24 * 3600 * 1000).toISOString();
  const q = (table, sel) => supabase
    .from(table).select(sel)
    .not('deleted_at', 'is', null)
    .gte('deleted_at', cutoff)
    .order('deleted_at', { ascending: false });
  const antworten = await Promise.all([
    q('sessions', 'id, athlete_id, exercise_name, date, block_run_id, deleted_at'),
    q('competitions', 'id, athlete_id, name, date, deleted_at'),
    q('exercises', 'id, owner_id, athlete_id, name, uci_code, deleted_at'),
    q('programs', 'id, owner_id, athlete_id, name, deleted_at'),
    q('feedback_entries', 'id, athlete_id, exercise_name, created_by, deleted_at'),
    q('goals', 'id, athlete_id, exercise_id, target_rate, due_date, deleted_at'),
    q('block_runs', 'id, athlete_id, block_name, date, seconds, ok, created_by, created_at, deleted_at'),
    q('groups', 'id, name, created_by, deleted_at'),
    supabase.from('group_members').select('group_id').eq('user_id', ich).eq('role', 'leiter'),
    supabase.from('athletes').select('id, name, last_name, type, auth_user_id, created_by_coach_id'),
    supabase.from('exercises').select('id, name'),
    supabase.from('athlete_coaches').select('athlete_id, coach_id, is_admin').eq('coach_id', ich),
    supabase.from('team_members').select('team_id, athlete_id'),
  ]);
  const fehler = antworten.find(a => a.error)?.error;
  if (fehler) { console.warn('Papierkorb:', fehler.message); return null; }
  const [se, co, ex, pr, fb, zi, bl, gr, leite, ath, alleEx, trainer, teams] = antworten;
  // Die Regeln der Datenbank zeigen mehr, als man zurückholen kann oder darf.
  const auswahl = sichtbareSportler(ath.data, trainer.data, teams.data, ich);
  const meine = new Set(auswahl.map(a => a.id));
  const verwaltet = new Set(auswahl.filter(sportler => darfZiele({ admin, sportler, trainer: trainer.data, ich })).map(a => a.id));
  const exName = new Map((alleEx.data || []).map(e => [e.id, e.name]));
  // Wessen Eintrag ist das? Die Regeln lassen einen Trainer auch Gelöschtes seiner
  // Sportler sehen — ohne Namen war nicht erkennbar, zu wem ein Eintrag gehört.
  const athName = new Map((ath.data || []).map(a => [a.id, [a.name, a.last_name].filter(Boolean).join(' ')]));
  const items = [];
  const dazu = (antwort, kind, table, rest) => (antwort.data || []).filter(r => table === 'groups' || meinPapierkorb(table, r, ich, meine, verwaltet)).forEach(r => items.push({
    kind, table, id: r.id, deleted_at: r.deleted_at, date: r.date || null,
    athlete: (r.athlete_id && athName.get(r.athlete_id)) || null, ...rest(r) }));
  // Versuche, die mit ihrem Block-Lauf gelöscht wurden, stehen nicht einzeln da: sie kommen
  // mit ihm zurück. Allein zählten sie wieder als Training der Übung.
  const laeufe = new Map((bl.data || []).map(r => [r.id, zugleich(r.deleted_at)]));
  const mitLauf = (r) => { const z = laeufe.get(r.block_run_id), d = new Date(r.deleted_at).toISOString(); return !!z && d >= z[0] && d <= z[1]; };
  dazu({ data: (se.data || []).filter(r => !mitLauf(r)) }, 'session', 'sessions', r => ({ name: r.exercise_name }));
  dazu(co, 'competition', 'competitions', r => ({ name: r.name }));
  dazu(ex, 'exercise', 'exercises', r => ({ name: r.name || r.uci_code, uci_code: r.uci_code }));
  dazu(pr, 'program', 'programs', r => ({ name: r.name }));
  dazu(fb, 'feedback', 'feedback_entries', r => ({ name: r.exercise_name }));
  dazu(zi, 'goal', 'goals', r => ({ name: exName.get(r.exercise_id), rate: r.target_rate, date: r.due_date }));
  dazu(bl, 'blockRun', 'block_runs', r => ({ name: r.block_name, seconds: r.seconds, ok: r.ok }));
  // Eine gelöschte Gruppe holt zurück, wer sie leitet. Sehen dürfen sie auch die Mitglieder.
  const geleitet = new Set((leite.data || []).map(m => m.group_id));
  dazu({ data: (gr.data || []).filter(g => g.created_by === ich || geleitet.has(g.id)) }, 'group', 'groups', r => ({ name: r.name }));
  items.sort((a, b) => (b.deleted_at || '').localeCompare(a.deleted_at || ''));
  return items;
}

/** Von … bis: gilt als im selben Zug gelöscht. Das iPhone stempelt Versuche und Lauf nacheinander. */
const zugleich = (wann) => [-60000, 60000].map(ms => new Date(Date.parse(wann) + ms).toISOString());

/** Zurückholen: deleted_at → null. Zu einem Block-Lauf gehören die Versuche, die im selben
 *  Zug mit ihm gelöscht wurden; einzeln früher Gelöschtes bleibt weg. */
export async function restoreTrashItem({ table, id, deleted_at }) {
  if (table === 'block_runs') {
    const [von, bis] = zugleich(deleted_at);
    const { error } = await supabase.from('sessions').update({ deleted_at: null })
      .eq('block_run_id', id).gte('deleted_at', von).lte('deleted_at', bis);
    if (error) return { error };
  }
  return genauEine(supabase.from(table).update({ deleted_at: null }).eq('id', id));
}

/** Endgültig löschen (echtes DELETE). Die Versuche eines Laufs gehen mit: die Datenbank löste
 *  sonst nur die Verbindung, und sie stünden als eigene Trainings im Papierkorb.
 *  Eine Übung bleibt, solange Trainings oder Ziele an ihr hängen (`haengt`): die Datenbank
 *  löschte sie mit. Lässt sich das nicht nachsehen, wird auch nicht gelöscht. */
export async function purgeTrashItem({ table, id }) {
  if (table === 'exercises') {
    const da = await Promise.all(['sessions', 'goals'].map(t => supabase.from(t).select('id').eq('exercise_id', id).limit(1)));
    const error = da.find(a => a.error)?.error;
    if (error) return { error };
    if (da.some(a => a.data?.length)) return { error: null, haengt: true };
  }
  if (table === 'block_runs') {
    const { error } = await supabase.from('sessions').delete().eq('block_run_id', id).not('deleted_at', 'is', null);
    if (error) return { error };
  }
  return genauEine(supabase.from(table).delete().eq('id', id));
}

/** Lassen die Regeln etwas nicht zu, meldet der Server keinen Fehler, sondern null Zeilen. */
async function genauEine(abfrage) {
  const { data, error } = await abfrage.select('id');
  return { error: error || (data?.length ? null : { message: '' }) };
}

// Phase 9d-2: migriert Blob-Daten (sessions/competitions/programs/exercises)
// in die relationalen DB-Tabellen. Idempotent durch Setzen eines Flags.
export async function migrateBlobToTables() {
  const { data, error } = await supabase.rpc('migrate_blob_to_tables');
  return { data, error };
}

// Self-Service-Kontolöschung (Apple-Pflicht 5.1.1(v)): der eingeloggte Nutzer
// löscht sein EIGENES Konto samt aller Daten (ON DELETE CASCADE). Danach wird
// die Session beendet. Unwiderruflich.
export async function deleteMyAccount() {
  const { error } = await supabase.rpc('delete_my_account');
  if (!error) { try { await supabase.auth.signOut(); } catch { /* egal */ } }
  return { error };
}

// =============================================================
// Multi-Trainer (Phase 11) — athlete_coaches + coach_invites
// =============================================================
// Mehrere Trainer pro Sportler. Jeder Trainer hat seinen eigenen Code.
// Codes rotieren automatisch, wenn sie >24h alt und nicht eingelöst sind
// (Lazy-Rotation beim Anzeigen).

export async function generateCoachInvite(athleteId, label = null) {
  const { data, error } = await supabase.rpc('generate_coach_invite', {
    target_athlete_id: athleteId,
    label_text: label,
  });
  return { data, error };
}

export async function rotateStaleCoachInvites(athleteId) {
  const { data, error } = await supabase.rpc('rotate_stale_coach_invites', {
    target_athlete_id: athleteId,
  });
  return { data, error };
}

export async function fetchCoachInvites(athleteId = null) {
  let q = supabase.from('coach_invites')
    .select('id, athlete_id, claim_code, label, claim_code_rotated_at, used_at, used_by_coach_id, created_at')
    .order('created_at', { ascending: false });
  if (athleteId) q = q.eq('athlete_id', athleteId);
  const { data, error } = await q;
  if (error) { console.warn('coach_invites fetch:', error.message); return []; }
  return data || [];
}

export async function deleteCoachInvite(id) {
  const { error } = await supabase.from('coach_invites').delete().eq('id', id);
  return { error };
}

// null bei Fehler.
export async function fetchAthleteCoaches(athleteId = null) {
  let q = supabase.from('athlete_coaches')
    .select('athlete_id, coach_id, added_at, is_admin')
    .order('added_at', { ascending: true });
  if (athleteId) q = q.eq('athlete_id', athleteId);
  const { data, error } = await q;
  if (error) { console.warn('athlete_coaches fetch:', error.message); return null; }
  return data || [];
}

// Sportler schaltet einem Trainer volle Rechte frei (oder entzieht sie) —
// setzt athlete_coaches.is_admin. Nur der Sportler/Owner darf das (RLS).
export async function setCoachAdmin(athleteId, coachId, isAdmin) {
  const { error } = await supabase.from('athlete_coaches')
    .update({ is_admin: isAdmin })
    .eq('athlete_id', athleteId)
    .eq('coach_id', coachId);
  return { error };
}

export async function removeAthleteCoach(athleteId, coachId) {
  // Der Haupttrainer steht zusätzlich am Sportler selbst und behielte darüber vollen Zugriff. Diese
  // Stelle zuerst: Scheitert einer der Schritte, steht der Trainer noch in der Liste, und man kann
  // es noch einmal versuchen. (Die Datenbank zieht es seit 20261225_trainer_entfernen.sql selbst nach.)
  // Ohne eigenes Konto ist der Haupttrainer der einzige Besitzer: Dann bleibt er stehen, sonst gehörte
  // der Sportler niemandem mehr.
  const haupt = await supabase.from('athletes')
    .update({ created_by_coach_id: null })
    .eq('id', athleteId)
    .eq('created_by_coach_id', coachId)
    .not('auth_user_id', 'is', null);
  if (haupt.error) return { error: haupt.error };
  // Nur eine zurückgegebene Zeile heißt „entfernt“. Ohne Treffer hat der Trainer noch Zugriff.
  const { data, error } = await supabase.from('athlete_coaches')
    .delete()
    .eq('athlete_id', athleteId)
    .eq('coach_id', coachId)
    .select('coach_id');
  return { error: error || (data?.length ? null : { code: 'keine-zeile' }) };
}

/** Worum geht es bei diesem Sportler- oder Trainer-Code? Für die Frage vor dem Einlösen, ändert nichts.
 *  { status, art: 'sportler' | 'trainer', name, von, belegt, trainings, competitions }
 *  art '' = noch nicht bekannt. ersetzt: Das eigene Profil ist leer und verschwindet beim Einlösen.
 *  Kennt die Datenbank die Auskunft noch nicht, löscht sie beim Einlösen auch noch das eigene Profil
 *  samt allen Trainings. Dann sieht das Web wie das iPhone (codeInfo) selbst nach, ob etwas daran
 *  hängt. Lässt es sich nicht nachsehen, gilt es nie als leer.
 *  @param art   woran der Link zu erkennen war, leer beim getippten Code
 *  @param hier  (id) => haengtAn(…): was dieses Gerät schon weiß, auch was noch auf das Senden wartet */
export async function athleteCodeInfo(code, art, hier = () => null) {
  const daneben = (error) => ({ status: keineVerbindung(error) ? 'ohne_netz' : 'fehler' });
  const neu = await supabase.rpc('sportler_code_info', { input_code: code });
  let info = neu.data || { status: 'unbekannt' };
  const alt = !!neu.error;
  if (alt) {
    if (!['PGRST202', '42883'].includes(neu.error.code)) return daneben(neu.error);
    const { data, error } = await supabase.rpc('coach_invite_info', { input_code: code });
    if (error) return daneben(error);
    if (data?.status === 'abgelaufen') return { status: 'abgelaufen' };
    info = data?.status === 'offen' ? { status: 'offen', art: 'trainer', name: data.athlete || '', von: data.inviter }
      : { status: 'offen', art: art === 'sportler' ? art : '', name: '' };
  }
  if (info.status !== 'offen' || info.art === 'trainer' || info.belegt) return info;

  const ich = currentUserId();
  if (!ich) return { status: 'fehler' };
  const profil = await supabase.from('athletes').select('id').eq('auth_user_id', ich).limit(1);
  if (profil.error) return daneben(profil.error);
  const id = profil.data?.[0]?.id;
  if (!id) return info;
  const da = hier(id);
  if (da && da.trainings + da.wettkaempfe > 0) return { ...info, belegt: true, trainings: da.trainings, competitions: da.wettkaempfe };
  if (alt) {
    // Dieselben Listen wie `sportlerprofil_eintraege` in der Datenbank, auch der Papierkorb zählt.
    const mit = (t, spalte = 'athlete_id') => supabase.from(t).select(spalte).eq(spalte, id).limit(1);
    const haengt = await Promise.all([...['sessions', 'competitions', 'exercises', 'programs', 'goals', 'feedback_entries', 'block_runs',
      'group_members', 'team_members'].map(t => mit(t)), mit('team_members', 'team_id')]);
    const error = haengt.find(a => a.error)?.error;
    if (error) return daneben(error);
    if (haengt.some(a => a.data?.length)) {
      const [s, c] = await Promise.all(['sessions', 'competitions'].map(t => supabase.from(t).select('id', { count: 'exact' }).eq('athlete_id', id).is('deleted_at', null).limit(1)));
      return { ...info, belegt: true, trainings: s.count, competitions: c.count };   // scheitert das Zählen, fehlen nur die Zahlen
    }
  }
  return { ...info, ersetzt: true };
}

// Bidirektionaler Code-Einlöser (Phase 9b):
// - Wenn der gefundene Athlet keinen User-Account hat → setzt eigenen User als auth_user_id
// - Wenn der gefundene Athlet keinen Coach hat → setzt eigenen User als coach (nur für coach/admin)
export async function redeemAthleteCode(code) {
  const { data, error } = await supabase.rpc('redeem_athlete_code', { input_code: code });
  return { data, error };
}

// =============================================================
// Admin-Users — privilegierte Auth-Aktionen
// =============================================================
// Diese Funktionen sind NUR für den App-Owner (Ruben) gedacht.
// Die Edge-Function lehnt Aufrufe von allen anderen E-Mails ab.
// Wir prüfen die Owner-Eigenschaft zusätzlich im Frontend (s.u.),
// damit Buttons gar nicht erst angezeigt werden.

// Wer ist Owner? Primärer Anker ist die stabile Supabase-Auth-UID.
// Email kann sich ändern (iCloud-Hide-My-Email, Provider-Wechsel) —
// die UUID nicht. Email-Allowlist bleibt als Defense-in-Depth-Fallback.
export const OWNER_USER_IDS = [
  '339bfe2b-e0c5-4a1b-8a94-d44d2c0cb3d4', // Ruben
];
export const OWNER_EMAILS = [
  'felder-regenbogen9q@icloud.com',
  'info@neue-weberei.de',
];

export function isAppOwner(session) {
  const u = session?.user;
  if (!u) return false;
  if (OWNER_USER_IDS.includes(u.id)) return true;
  const email = (u.email || '').toLowerCase();
  return !!email && OWNER_EMAILS.includes(email);
}

async function callAdminFn(action, payload = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: { message: 'Nicht angemeldet' } };
  const { data, error } = await supabase.functions.invoke('admin-users', {
    body: { action, ...payload },
  });
  if (error) {
    // Edge-Function-Fehler kommen oft als FunctionsHttpError mit
    // einem context-Body — den extrahieren wir lesbar.
    let msg = error.message || 'Admin-Aufruf fehlgeschlagen';
    try {
      const ctx = error.context;
      if (ctx && typeof ctx.json === 'function') {
        const body = await ctx.json();
        if (body?.error) msg = body.error;
      }
    } catch { /* ignore */ }
    return { error: { message: msg } };
  }
  if (data?.error) return { error: { message: data.error } };
  return { data };
}

export async function adminListUsers() {
  return callAdminFn('list_users');
}
export async function adminGetUser({ user_id, email } = {}) {
  return callAdminFn('get_user', { user_id, email });
}
export async function adminSendMagicLink({ user_id, email } = {}) {
  return callAdminFn('send_magic_link', { user_id, email });
}
export async function adminConfirmEmail(user_id) {
  return callAdminFn('confirm_email', { user_id });
}
export async function adminSetRole(user_id, role) {
  return callAdminFn('set_role', { user_id, role });
}
export async function adminSetDisplayName(user_id, display_name) {
  return callAdminFn('set_display_name', { user_id, display_name });
}
export async function adminUpdateEmail(user_id, email, confirm = false) {
  return callAdminFn('update_email', { user_id, email, confirm });
}
export async function adminDeleteUser(user_id) {
  return callAdminFn('delete_user', { user_id });
}
export async function adminCreateImpersonation(user_id) {
  return callAdminFn('create_impersonation', { user_id });
}

// ============================================================
// Rückmelde-Links (QR-Code) — abgeben ohne Konto
// ============================================================
//
// Zwei Welten in einer Datei, deshalb hier getrennt notiert:
//
//   createFeedbackLink / revokeFeedbackLink / fetchFeedbackLinks
//     laufen ANGEMELDET — der Leiter erzeugt und verwaltet seine Links.
//
//   feedbackLinkOpen / feedbackLinkExercises / feedbackLinkSubmit
//     laufen OHNE Anmeldung, mit dem anon-Schlüssel. Sie geben nie fremde
//     Rückmeldungen heraus; die Prüfung steckt in der Datenbank
//     (20261213_feedback_ohne_konto.sql).
//
// Der Code hier ist NICHT groups.join_code. Der gibt Einblick, dieser nicht.

export async function createFeedbackLink({ groupId = null, athleteId = null, label = null } = {}) {
  const { data, error } = await supabase.rpc('create_feedback_link', {
    gid: groupId, aid: athleteId, bezeichnung: label,
  });
  if (error) return { error };
  const r = Array.isArray(data) ? data[0] : data;
  return { id: r?.id, code: r?.code };
}

export async function revokeFeedbackLink(id) {
  const { error } = await supabase.rpc('revoke_feedback_link', { link_id: id });
  return { error };
}

export async function fetchFeedbackLinks({ groupId = null, athleteId = null } = {}) {
  let q = supabase.from('feedback_links')
    .select('id, code, group_id, athlete_id, label, created_at, revoked_at, last_used_at, use_count')
    .is('revoked_at', null)
    .order('created_at', { ascending: false });
  if (groupId) q = q.eq('group_id', groupId);
  if (athleteId) q = q.eq('athlete_id', athleteId);
  const { data, error } = await q;
  if (error) return [];
  return data || [];
}

/** Die Adresse, die hinter dem QR-Code steckt. */
export const feedbackLinkUrl = (code) => linkUrl('rueckmeldung', code);

/** Link öffnen — gibt Titel und die Sportler zur Auswahl. Ohne Anmeldung. `error`: Textschlüssel. */
export async function feedbackLinkOpen(code) {
  const { data, error } = await supabase.rpc('feedback_link_open', { input_code: code });
  if (error) return { error: linkFehler(error) };
  const r = Array.isArray(data) ? data[0] : data;
  if (!r) return { error: 'fblink.invalidTitle' };
  return { art: r.art, titel: r.titel, athleten: r.athleten || [] };
}

/** Die Übungen, zu denen dieser Sportler schon Rückmeldungen hat. */
export async function feedbackLinkExercises(code, athleteId) {
  const { data, error } = await supabase.rpc('feedback_link_exercises', {
    input_code: code, aid: athleteId,
  });
  if (error) return [];
  return data || [];
}

/** Rückmeldung abgeben. Ohne Anmeldung. `error`: Textschlüssel oder Satz aus der Datenbank. */
export async function feedbackLinkSubmit({
  code, athleteId, author, fehlerbild, handlungsanweisung,
  uebungCode = null, uebungName = null, wo = null, datum = null, video = null,
}) {
  const { data, error } = await supabase.rpc('feedback_link_submit', {
    input_code: code, aid: athleteId, autor: author,
    fehler: fehlerbild, anweisung: handlungsanweisung,
    uebung_code: uebungCode, uebung_name: uebungName,
    wo, datum,
    // Die Datenbank prüft den Link (nur http/s, höchstens 500 Zeichen) — hier
    // schreibt jemand ohne Konto, und angeklickt wird er später von anderen.
    video: video || null,
  });
  if (error) return { error: linkFehler(error) };
  return { id: data };
}

/** Reglement-Suche für die Abgabeseite.
 *
 *  Über eine eigene RPC, nicht über die Tabelle: `uci_exercises` ist nur für
 *  `authenticated` lesbar (Policy `uci_exercises_select_authenticated`), und wer
 *  über den QR-Code kommt, hat kein Konto — die direkte Abfrage kam leer zurück.
 *  Die Tabelle dafür für jeden freizugeben wäre zu viel: in der Aufbereitung
 *  steckt Arbeit. `feedback_link_uci_search` prüft stattdessen den Link und gibt
 *  höchstens 30 Zeilen heraus. */
/// `discipline` null (Vorgabe) sucht über ALLE Disziplinen. Vorher stand hier
/// fest '1er' — damit fand niemand „Lenkerstanddrehung", eine 2er-Übung, und
/// tippte den Namen wieder von Hand. Genau so entstehen die Schreibweisen, die
/// wir gerade loswerden. Die Antwort trägt die Disziplin jetzt mit.
export async function searchUciExercises(code, term, { discipline = null } = {}) {
  const t = String(term || '').trim();
  if (t.length < 2) return [];
  const { data, error } = await supabase.rpc('feedback_link_uci_search', {
    input_code: code, term: t, disziplin: discipline || null,
  });
  if (error) return [];
  return data || [];
}
