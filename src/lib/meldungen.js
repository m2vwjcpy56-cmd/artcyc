// Was steht da, wenn der Server Nein sagt oder gar nicht antwortet? — geprüft in docs/meldungen-test.mjs
//
// Gibt Textschlüssel zurück, `t()` macht daraus einen Satz in der Sprache der App. Entschieden wird
// am Fehlercode, nie am englischen Text. Was die Datenbank selbst auf Deutsch formuliert und wofür es
// keinen eigenen Satz gibt, kommt unverändert zurück; `t()` lässt es stehen.

/** Ohne Fehlercode kam keine Antwort: kein Netz, Zeitablauf, Server nicht da. Mit Code hat er Nein gesagt. */
export const keineVerbindung = (f) => !!f && !f.code;

const nach = (f, anfaenge, sonst) => {
  if (keineVerbindung(f)) return 'fb.offline';
  const text = String(f.message || '');
  const treffer = anfaenge.find(([a]) => text.startsWith(a));
  return treffer ? treffer[1] : sonst(text);
};
// P0001 = in der Datenbank selbst formuliert („Bitte den eigenen Namen eintragen.“)
const eigenerSatz = (f, ersatz) => (text) => (f.code === 'P0001' && text ? text : ersatz);

/** Der Grund im Blatt „Nicht gespeichert“, je Eintrag aus der Warteschlange. */
export const abgelehntGrund = ({ entity, abgelehnt: { code } }) => (code === 'P0002' ? 'sync.notThere'
  : entity === 'exercise' && code === '23505' ? 'exercise.exists' : code);

/** Rolle, Entfernen, Verschieben, Umbenennen, Löschen, Link anlegen und zurückziehen. */
export const gruppenFehler = (f) => nach(f, [], () => 'group.changeFailed');
/** Einen fehlenden Nachnamen nachtragen. */
export const nachnameFehler = (f) => nach(f, [], eigenerSatz(f, 'group.changeFailed'));
/** Einer Gruppe mit einem Code beitreten. */
export const beitrittFehler = (f) => nach(f, [['Zu viele', 'group.linkBlocked']], () => 'group.joinFailed');
/** Eine Einladung aus der Mail annehmen. */
export const einladungFehler = (f) => nach(f, [
  ['Einladung unbekannt', 'invite.unknown'], ['Einladung abgelaufen', 'invite.expired'],
  ['Einladung schon angenommen', 'invite.already'], ['Einladung zurueckgezogen', 'invite.revoked'],
  ['Die Gruppe gibt es nicht mehr', 'invite.groupGone'], ['Zu viele', 'group.linkBlocked'], ['Code unbekannt', 'group.joinFailed'],
], eigenerSatz(f, 'group.changeFailed'));
/** Die Seite hinter dem QR-Code. */
export const linkFehler = (f) => nach(f, [
  ['Zu viele Versuche', 'group.linkBlocked'], ['Dieser Link ist nicht', 'fblink.invalidTitle'],
], eigenerSatz(f, 'fb.saveFailed'));

/** Anmelden, Registrieren, Code, Bestätigungs-Mail, Passwort. „Nicht bestätigt“ behandelt die
 *  Anmeldeseite selbst. `sonst`: was bei Unbekanntem dasteht. */
export function anmeldeFehler(f, sonst = 'auth.failed') {
  if (f?.name === 'AuthRetryableFetchError' || globalThis.navigator?.onLine === false) return 'fb.offline';
  return ANMELDUNG[f?.code] || sonst;
}
/** Der Link aus der Mail ließ sich nicht einlösen. Ohne Verbindung ist er nicht abgelaufen. */
export const linkFehlt = (f) => anmeldeFehler({ name: f?.name }, 'link.expired');
const ANMELDUNG = {
  invalid_credentials: 'auth.wrongLogin', user_already_exists: 'auth.userExists', email_exists: 'auth.userExists',
  weak_password: 'auth.weakPassword', same_password: 'auth.samePassword', otp_expired: 'auth.codeInvalid',
  over_email_send_rate_limit: 'auth.tooMany', over_request_rate_limit: 'auth.tooMany',
};

/** Was die Einladung per Mail ergeben hat. `gut` nur, wenn überhaupt eine Mail hinausging. Eine
 *  Adresse, deren Domain es nicht gibt, wird beim Namen genannt: so springt der Tippfehler ins Auge. */
export function einladungsMeldung({ data, error }, t) {
  if (error) return { gut: false, text: t(error.message) };
  const n = data?.sent ?? 0, offen = data?.failed || [];
  const ohneDomain = offen.filter(f => f.reason === 'unbekannte-domain').map(f => f.email);
  const rest = offen.length - ohneDomain.length;
  const teile = [
    n > 0 && t('group.inviteSent', { n }),
    ohneDomain.length > 0 && t('group.inviteBadDomain', { list: ohneDomain.join(', ') }),
    rest > 0 && t('group.inviteFailed', { n: rest }),
  ].filter(Boolean);
  return { gut: n > 0, text: teile.join(' · ') || t('group.changeFailed') };
}
