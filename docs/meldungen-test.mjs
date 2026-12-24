// node docs/meldungen-test.mjs — was dasteht, wenn etwas nicht ging, und wohin die Links zeigen. Ohne Browser.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { abgelehntGrund, anmeldeFehler, beitrittFehler, einladungFehler, einladungsMeldung, gruppenFehler, keineVerbindung, linkFehler, linkFehlt, nachnameFehler } from '../src/lib/meldungen.js';
let ok = 0, n = 0; const t = (name, a, b = true) => { n++; if (JSON.stringify(a) === JSON.stringify(b)) ok++; else console.log('FALSCH', name, JSON.stringify(a), 'statt', JSON.stringify(b)); };
const pfad = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const lade = async (datei, rest = {}) => {
  const { outputFiles } = await build({ entryPoints: [pfad(datei)], bundle: true, write: false, format: 'esm', logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.DEV': 'false', 'import.meta.env': '{}' }, ...rest });
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
};
const { translate } = await lade('src/lib/i18n.jsx');
const de = (k, v) => translate('de', k, v);

const netz = { message: 'TypeError: Failed to fetch', code: '' }, sagt = (message) => ({ code: 'P0001', message });
t('kein Netz ist keine Ablehnung', [keineVerbindung(netz), keineVerbindung(sagt('x')), keineVerbindung(null)], [true, false, false]);
t('kein Netz: überall derselbe Satz', [beitrittFehler, einladungFehler, gruppenFehler, linkFehler, nachnameFehler].map(f => f(netz)), Array(5).fill('fb.offline'));
t('Beitritt', ['Code unbekannt', 'Zu viele falsche Versuche. Warte eine Stunde.'].map(m => beitrittFehler(sagt(m))), ['group.joinFailed', 'group.linkBlocked']);
t('Einladung', ['Einladung unbekannt', 'Einladung abgelaufen', 'Einladung schon angenommen', 'Einladung zurueckgezogen', 'Die Gruppe gibt es nicht mehr'].map(m => einladungFehler(sagt(m))),
  ['invite.unknown', 'invite.expired', 'invite.already', 'invite.revoked', 'invite.groupGone']);
t('Einladung: anderer Satz der Datenbank bleibt lesbar', de(einladungFehler(sagt('Das Sportlerprofil gehoert nicht zu diesem Konto'))), 'Das Sportlerprofil gehoert nicht zu diesem Konto');
t('QR-Formular', ['Dieser Link ist nicht (mehr) gültig.', 'Zu viele Versuche. Bitte später erneut probieren.', 'Bitte den eigenen Namen eintragen.'].map(m => linkFehler(sagt(m))),
  ['fblink.invalidTitle', 'group.linkBlocked', 'Bitte den eigenen Namen eintragen.']);
t('technischer Fehler: nie der Rohtext', [linkFehler, gruppenFehler, einladungFehler].map(f => f({ code: '42501', message: 'permission denied' })), ['fb.saveFailed', 'group.changeFailed', 'group.changeFailed']);
t('Nicht gespeichert: ein Satz statt P0002', ['session', 'exercise'].map(entity => de(abgelehntGrund({ entity, abgelehnt: { code: 'P0002' } }))), Array(2).fill('Gibt es am Server nicht mehr, oder es gehört jemand anderem.'));
t('… die Übung gibt es schon, sonst der Fehlercode', [['exercise', '23505'], ['session', '23505'], ['session', '22P02']].map(([entity, code]) => de(abgelehntGrund({ entity, abgelehnt: { code } }))), ['Diese Übung gibt es schon', '23505', '22P02']);
t('Gruppe: keine Zeile getroffen', gruppenFehler({ code: 'keine-zeile' }), 'group.changeFailed');

// „Erneut senden“ und der erste Versand sagen dasselbe
const m = (sent, failed, error) => einladungsMeldung({ data: error ? null : { sent, failed }, error }, de);
t('0 verschickt: kein Häkchen', m(0, [{ email: 'a@gibtsnicht.test', reason: 'unbekannte-domain' }]), { gut: false, text: 'a@gibtsnicht.test — diese Adresse gibt es nicht.' });
t('eine von zweien', m(1, [{ email: 'b@x.test', reason: '550' }]), { gut: true, text: 'Einladung verschickt. · Eine konnte nicht zugestellt werden.' });
t('gar nichts ging', [m(0, [], { message: 'fb.offline' }).text, m(0, []).text], [de('fb.offline'), de('group.changeFailed')]);

// Links: fest auf /web/gruppen, egal wo man gerade steht (die Fassung 1.3.8 verschluckt /web?rueckmeldung=)
const speicher = { getItem: (k) => (k.endsWith('-auth-token') ? '{"refresh_token":"r","user":{"id":"ich"}}' : null), setItem() {}, removeItem() {} };
Object.assign(globalThis, { localStorage: speicher, sessionStorage: speicher, window: { location: new URL('https://beispiel.test/web/feedback'), history: { replaceState() {} }, addEventListener() {} } });
const antworten = []; const rufe = [];
globalThis.__rpc = async (name, p) => { rufe.push([name, p]); return antworten.shift(); };
globalThis.__von = (tabelle) => { const o = {}; for (const k of ['select', 'eq', 'update', 'delete', 'insert', 'limit', 'not', 'gte', 'order']) o[k] = (...a) => { rufe.push([tabelle, k, ...a]); return o; }; o.then = (f) => f(antworten.shift()); return o; };
const sb = await lade('src/lib/supabase.js', { plugins: [{ name: 'ersatz', setup(b) {
  b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'ersatz', namespace: 'ersatz' }));
  b.onLoad({ filter: /.*/, namespace: 'ersatz' }, () => ({ contents: `export const createClient = () => ({ rpc: (...a) => globalThis.__rpc(...a), from: (x) => globalThis.__von(x),
    auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({}) } });` }));
} }] });
t('Rückmelde-Link', sb.feedbackLinkUrl('AB C'), 'https://artcyc.app/web/gruppen?rueckmeldung=AB%20C');
t('Sportler-Link', sb.athleteLinkUrl('XYZ'), 'https://artcyc.app/web/gruppen?sportler=XYZ');

// Beitritt ohne Profil: erst nachsehen, ob es die Gruppe gibt, dann das Profil, dann beitreten
antworten.push({ data: [{ out_status: 'offen', out_name: 'G', out_members: 1 }] }, { data: [] }, { data: 'neu' }, { data: 'g1' });
t('ohne Profil beigetreten: keiner scheitert', (await sb.joinGroupByCode('abc 234')).error ?? null, null);
t('mit dem gerade angelegten Profil', [rufe.filter(r => r[0] === 'mein_sportlerprofil_anlegen').length, rufe.at(-1)], [1, ['join_group', { input_code: 'ABC234', chosen_athlete: 'neu' }]]);
rufe.length = 0; antworten.push({ data: [{ out_status: 'unbekannt' }] });
t('falscher Code: Satz, und kein Profil entsteht', [beitrittFehler((await sb.joinGroupByCode('FALSCH')).error), rufe.length], ['group.joinFailed', 1]);
antworten.push({ error: netz }); t('kein Netz beim Beitritt', beitrittFehler((await sb.joinGroupByCode('ABC234')).error), 'fb.offline');
rufe.length = 0; antworten.push({ data: [{ id: 'a1' }] });
t('das vorhandene Profil bleibt eins', [(await sb.createMyAthleteProfile('Lena', 'X')).data.id, rufe.some(r => r.includes('update') || r[0] === 'mein_sportlerprofil_anlegen')], ['a1', false]);
antworten.push({ error: netz }); t('kein Netz bei der Einladung', (await sb.groupInviteInfo('t')).data.status, 'ohne_netz');
antworten.push({ data: [] }); t('0 Zeilen heißt nicht gelungen', gruppenFehler((await sb.setGroupMemberRole('m', 'leiter')).error), 'group.changeFailed');
antworten.push({ data: [{ id: 'm' }] }); t('getroffen heißt gelungen', (await sb.removeGroupMember('m')).error, null);

// Papierkorb: elf Listen. Fehlt eine, ist er nicht geladen, nicht leer.
const elf = (nr, was) => Array.from({ length: 11 }, (_, i) => (i === nr ? was : { data: [], error: null }));
antworten.length = 0; antworten.push(...elf(0, { data: [{ id: 's', exercise_name: 'Steiger', date: '2026-12-01', deleted_at: '2026-12-20T10:00:00Z' }], error: null }));
t('Papierkorb: ein gelöschtes Training', (await sb.fetchTrash()).map(x => [x.kind, x.name]), [['session', 'Steiger']]);
antworten.push(...elf(-1)); t('… wirklich leer', await sb.fetchTrash(), []);
antworten.push(...elf(4, { data: null, error: { message: 'Failed to fetch' } })); t('… eine Liste scheitert: nicht geladen', await sb.fetchTrash(), null);

// Anmelden (B14)
const auth = (code, name = 'AuthApiError') => anmeldeFehler({ name, code, message: 'Invalid login credentials' });
t('falsches Passwort', de(auth('invalid_credentials')), 'E-Mail oder Passwort stimmt nicht.');
t('gibt es schon', [auth('user_already_exists'), auth('email_exists')], ['auth.userExists', 'auth.userExists']);
t('zu einfach, zu oft, Code', [auth('weak_password'), auth('over_email_send_rate_limit'), auth('over_request_rate_limit'), auth('otp_expired')], ['auth.weakPassword', 'auth.tooMany', 'auth.tooMany', 'auth.codeInvalid']);
t('dasselbe Passwort noch einmal', de(auth('same_password')), 'Das ist dein bisheriges Passwort. Wähle ein anderes.');
t('kein Netz am Namen des Fehlers', de(auth(undefined, 'AuthRetryableFetchError')), 'Keine Verbindung. Versuch es gleich nochmal.');
t('Link aus der Mail: ohne Netz nicht „abgelaufen“', [linkFehlt({ name: 'AuthRetryableFetchError' }), linkFehlt({ name: 'AuthApiError', code: 'otp_expired' }), linkFehlt(undefined)], ['fb.offline', 'link.expired', 'link.expired']);
t('Unbekanntes nie im Rohtext', [auth('irgendwas'), auth(undefined), anmeldeFehler(new Error('x')), anmeldeFehler({ code: 'x' }, 'login.resetFailed')], ['auth.failed', 'auth.failed', 'auth.failed', 'login.resetFailed']);
t('auf Französisch', translate('fr', auth('invalid_credentials')), 'L’e-mail ou le mot de passe est incorrect.');
Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
t('Browser ist offline', auth('invalid_credentials'), 'fb.offline');
console.log(ok + '/' + n + ' bestanden'); process.exit(ok === n ? 0 : 1);
