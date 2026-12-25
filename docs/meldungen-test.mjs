// node docs/meldungen-test.mjs — was dasteht, wenn etwas nicht ging, und wohin die Links zeigen. Ohne Browser.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { abgelehntGrund, anmeldeFehler, beitrittFehler, codeBelegt, codeFehler, einladungFehler, einladungsMeldung, gruppenFehler, keineVerbindung, linkFehler, linkFehlt, nachnameFehler } from '../src/lib/meldungen.js';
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
globalThis.__von = (tabelle) => { const o = {}; for (const k of ['select', 'eq', 'is', 'update', 'delete', 'insert', 'limit', 'not', 'gte', 'order']) o[k] = (...a) => { rufe.push([tabelle, k, ...a]); return o; }; o.then = (f) => f(antworten.shift()); return o; };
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

// Papierkorb: dreizehn Listen. Fehlt eine, ist er nicht geladen, nicht leer.
const listen = (daten = {}) => Array.from({ length: 13 }, (_, i) => (daten[i]?.error ? daten[i] : { data: daten[i] || [], error: null }));
const weg = { deleted_at: '2026-12-20T10:00:00Z' }, ath = [{ id: 'A', name: 'Lena', auth_user_id: 'ich' }, { id: 'F', name: 'Fremd', auth_user_id: 'andere' }];
antworten.length = 0; antworten.push(...listen({ 0: [{ id: 's', athlete_id: 'A', exercise_name: 'Steiger', date: '2026-12-01', ...weg }, { id: 'f', athlete_id: 'F', exercise_name: 'Fremd', date: '2026-12-01', ...weg }], 9: ath }));
t('Papierkorb: das eigene Training, nicht das fremde', (await sb.fetchTrash()).map(x => [x.kind, x.name]), [['session', 'Steiger']]);
antworten.push(...listen({ 2: [['u1', null], ['u2', 'andere'], ['u3', 'ich']].map(([id, owner_id]) => ({ id, owner_id, athlete_id: 'A', name: id, ...weg })), 9: ath }));
t('… Übungen nur aus dem eigenen Konto', (await sb.fetchTrash()).map(x => x.id), ['u3']);
antworten.push(...listen()); t('… wirklich leer', await sb.fetchTrash(), []);
const team = [...ath, { id: 'T', name: 'Team', type: 'team', created_by_coach_id: 'andere' }], imTeam = [{ team_id: 'T', athlete_id: 'A' }], eins = (id) => [{ id, athlete_id: 'T', created_by: 'andere', ...weg }];
const korb = { 0: [{ id: 'v', athlete_id: 'T', block_run_id: 'r', ...weg }, ...eins('s')], 1: eins('c'), 4: eins('f'), 5: eins('g'), 6: eins('r'), 9: team, 12: imTeam };
antworten.push(...listen(korb)); t('… aus dem Team als Mitglied: was die Datenbank zurückgibt, Ziel und Lauf nicht, auch nicht dessen Versuche', (await sb.fetchTrash()).map(x => x.id), ['s', 'c', 'f']);
antworten.push(...listen({ ...korb, 11: [{ athlete_id: 'T', coach_id: 'ich', is_admin: true }] })); t('… mit vollen Rechten auch Ziel und Lauf', (await sb.fetchTrash()).map(x => x.id), ['s', 'c', 'f', 'g', 'r']);
antworten.push(...listen(korb)); t('… die Verwaltung ebenso', (await sb.fetchTrash({ admin: true })).map(x => x.id), ['s', 'c', 'f', 'g', 'r']);
antworten.push(...listen({ 4: { data: null, error: { message: 'Failed to fetch' } } })); t('… eine Liste scheitert: nicht geladen', await sb.fetchTrash(), null);
antworten.push(...listen({ 11: { data: null, error: { message: 'Failed to fetch' } } })); t('… auch die der Betreuten: nicht geladen, statt etwas zu verschweigen', await sb.fetchTrash(), null);

// Trainer entfernen: zuerst als Haupttrainer, dann die Zeile. Scheitert ein Schritt, sagt es die App.
rufe.length = 0; antworten.push({ error: null }, { data: [{ coach_id: 'T' }] });
t('Trainer entfernt', [(await sb.removeAthleteCoach('A', 'T')).error, rufe.filter(r => ['update', 'delete'].includes(r[1])).map(r => r.slice(0, 2))], [null, [['athletes', 'update'], ['athlete_coaches', 'delete']]]);
rufe.length = 0; antworten.push({ error: { code: '42501' } });
t('… der erste Schritt scheitert: Fehler, und die Zeile bleibt für den nächsten Versuch', [(await sb.removeAthleteCoach('A', 'T')).error?.code, rufe.some(r => r[1] === 'delete')], ['42501', false]);
antworten.push({ error: null }, { error: netz }); t('… der zweite scheitert: Fehler', gruppenFehler((await sb.removeAthleteCoach('A', 'T')).error), 'fb.offline');
antworten.push({ error: null }, { data: [] }); t('… der Server trifft keine Zeile: nicht entfernt', !!(await sb.removeAthleteCoach('A', 'T')).error, true);
t('… ohne eigenes Konto behält der Sportler seinen Haupttrainer', rufe.some(r => r[0] === 'athletes' && r[1] === 'not' && r[2] === 'auth_user_id' && r[3] === 'is' && r[4] === null), true);

// Sportler- und Trainer-Code
rufe.length = 0; antworten.push({ data: { status: 'offen', art: 'sportler', name: 'Lena' } }, { data: [] });
t('Auskunft vor dem Einlösen, eingelöst wird dabei nichts', [(await sb.athleteCodeInfo('ABC', 'sportler')).name, rufe.filter(r => r.length < 3 && r[1]?.input_code).map(r => r[0]), rufe.some(r => ['update', 'insert', 'delete'].includes(r[1]))], ['Lena', ['sportler_code_info'], false]);
const offen = { status: 'offen', art: 'sportler', name: 'Lena' }, frag = (a, art, hier) => { antworten.length = 0; antworten.push(...a); rufe.length = 0; return sb.athleteCodeInfo('ABC', art, hier); };
t('… ein leeres eigenes Profil wird ersetzt, das sagt die Seite', (await frag([{ data: offen }, { data: [{ id: 'A' }] }])).ersetzt, true);
t('… Einträge, die nur dieses Gerät kennt', await frag([{ data: offen }, { data: [{ id: 'A' }] }], '', (id) => (id === 'A' ? { trainings: 1, wettkaempfe: 2 } : null)), { ...offen, belegt: true, trainings: 1, competitions: 2 });
t('… beim Trainer-Code spielt das eigene Profil keine Rolle', [await frag([{ data: { ...offen, art: 'trainer' } }], '', () => ({ trainings: 9, wettkaempfe: 9 })), rufe.length], [{ ...offen, art: 'trainer' }, 1]);
// Die Datenbank kennt die Auskunft noch nicht. Dann löscht sie beim Einlösen auch das eigene Profil samt Inhalt.
const fehlt = { error: { code: 'PGRST202', message: 'x' } }, keine = { data: { status: 'unbekannt' } }, meins = { data: [{ id: 'A' }] }, leer = { data: [] }, zehn = (i, was) => Array.from({ length: 10 }, (_, k) => (k === i ? was : leer));
t('alte Datenbank: Trainer-Einladung mit Namen', await frag([fehlt, { data: { status: 'offen', athlete: 'Lena', inviter: 'Kim' } }]), { status: 'offen', art: 'trainer', name: 'Lena', von: 'Kim' });
t('… abgelaufen', await frag([fehlt, { data: { status: 'abgelaufen' } }]), { status: 'abgelaufen' });
t('… ohne eigenes Profil wird ohne Namen gefragt', [await frag([fehlt, keine, leer], 'sportler'), await frag([fehlt, keine, leer], 'trainer')], [{ status: 'offen', art: 'sportler', name: '' }, { status: 'offen', art: '', name: '' }]);
for (let i = 0; i < 10; i++) t('… hängt etwas am eigenen Profil, geht es nicht weiter (Liste ' + i + ')', await frag([fehlt, keine, meins, ...zehn(i, { data: [{}] }), { count: 12 }, { count: 3 }], 'sportler'), { status: 'offen', art: 'sportler', name: '', belegt: true, trainings: 12, competitions: 3 });
t('… nachgesehen wird überall, wo die Datenbank zählt', [...new Set(rufe.filter(r => r[1] === 'limit').map(r => r[0]))], ['athletes', 'sessions', 'competitions', 'exercises', 'programs', 'goals', 'feedback_entries', 'block_runs', 'group_members', 'team_members']);
t('… wirklich leer: ersetzen und es sagen', await frag([fehlt, keine, meins, ...zehn()], 'sportler'), { status: 'offen', art: 'sportler', name: '', ersetzt: true });
t('… nicht nachsehbar gilt nie als leer', [await frag([fehlt, keine, meins, ...zehn(6, { error: netz })]), await frag([fehlt, keine, { error: { code: '42501' } }]), await frag([fehlt, { error: netz }])], [{ status: 'ohne_netz' }, { status: 'fehler' }, { status: 'ohne_netz' }]);
antworten.length = 0;
antworten.push({ error: netz }, { error: { code: '42501', message: 'x' } }); t('… kein Netz, anderer Fehler', [await sb.athleteCodeInfo('A'), await sb.athleteCodeInfo('A')], [{ status: 'ohne_netz' }, { status: 'fehler' }]);
const code = (c, message = 'x', details) => codeFehler({ code: c, message, details }, de);
t('eigenes Profil hat Einträge: mit Zahlen und dem Weg', [/Trainings: 12, Wettkämpfe: 3/, /Meine Trainer/].map(r => r.test(code('AC001', 'x', '{"trainings":12,"competitions":3}'))), [true, true]);
const SPRACHEN = ['de', 'en', 'fr', 'it', 'es', 'cs', 'hu', 'ja'], ohne = SPRACHEN.map(s => codeBelegt({ trainings: 0, competitions: 0 }, (k, v) => translate(s, k, v)));
t('… ohne Zahlen ein ganzer Satz, in jeder Sprache', [code('AC001').startsWith('Dein Sportlerprofil hat schon Einträge. Damit'), ohne.filter(s => /[(（{0]/.test(s) || /\s[.。]/.test(s))], [true, []]);
t('… und mit Zahlen stehen sie da', SPRACHEN.filter(s => !/12.*3/.test(codeBelegt({ trainings: 12, competitions: 3 }, (k, v) => translate(s, k, v)))), []);
t('Code: falsch, abgelaufen, gesperrt, eigener, vergeben, kein Netz', [code('AC002'), code('AC003'), code('AC004'), code('P0001', 'Du kannst deinen eigenen Code nicht einlösen'), code('P0001', 'Sportler ist bereits verknüpft'), codeFehler(netz, de)],
  ['code.wrong', 'invite.expired', 'group.linkBlocked', 'code.own', 'code.taken', 'fb.offline'].map(k => de(k)));
t('… Unbekanntes nie im Rohtext', code('42501', 'permission denied'), de('group.changeFailed'));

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
