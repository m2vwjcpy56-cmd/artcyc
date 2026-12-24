// node docs/ziele-test.mjs — zwei Ziele je Übung (mit/ohne Seil), ohne Browser.
import { zieleJeUebung, freierSeilPlatz, zielFuerZeile, zielPlatz, zielSessions, zielVorschlag, hochrechnung, merkeErreicht, erreichtNachtragen, darfZiele, zielAenderung } from '../src/lib/ziele.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const g = (id, rope, extra = {}) => ({ id, exercise_id: 'E', stage: 'einzeln', rope, achieved_at: null, ...extra });
const ids = (l) => l.map(x => x.id).join('');
const seil = { has_rope_variant: true }, ohneVariante = { has_rope_variant: false };

t('Platz: fehlend und null sind egal', zielPlatz({}) === null && zielPlatz({ rope: null }) === null);
t('Platz: false ist nicht egal', zielPlatz({ rope: false }) === false && zielPlatz({ rope: true }) === true);

t('leer', zieleJeUebung(null, 'E').length === 0);
t('Reihenfolge egal, mit, ohne', ids(zieleJeUebung([g('o', false), g('m', true), g('e', null)], 'E')) === 'emo');
t('andere Übung und andere Stufe bleiben draußen',
  !zieleJeUebung([g('x', null, { exercise_id: 'F' }), g('y', true, { stage: 'ablauf' })], 'E').length);
t('alte Ziele ohne Stufe zählen mit', ids(zieleJeUebung([g('a', null, { stage: null })], 'E')) === 'a');
t('offen schlägt erreicht', ids(zieleJeUebung([g('alt', true, { achieved_at: '2026-12-01' }), g('neu', true)], 'E')) === 'neu');
t('sonst das zuletzt erreichte',
  ids(zieleJeUebung([g('a', true, { achieved_at: '2026-10-01' }), g('b', true, { achieved_at: '2026-12-01' })], 'E')) === 'b');
t('erreicht auf einem Platz verdrängt keinen anderen',
  ids(zieleJeUebung([g('m', true, { achieved_at: '2026-12-01' }), g('o', false)], 'E')) === 'mo');

t('frei: zuerst mit Seil', freierSeilPlatz([]) === true && freierSeilPlatz([g('e', null)]) === true);
t('frei: false ist ein Platz', freierSeilPlatz([g('m', true)]) === false);
t('frei: nichts mehr', freierSeilPlatz([g('m', true), g('o', false)]) === undefined);

const alle = [g('e', null), g('m', true), g('o', false)];
t('Zeile: eigenes Ziel vor egal', zielFuerZeile(alle, seil, true).id === 'm' && zielFuerZeile(alle, seil, false).id === 'o');
t('Zeile: sonst egal', zielFuerZeile([g('e', null), g('m', true)], seil, false).id === 'e');
t('Zeile: nie das der anderen', zielFuerZeile([g('m', true)], seil, false) === null);
t('Zeile ohne Seil-Angabe gilt als ohne', zielFuerZeile(alle, seil, undefined).id === 'o');
t('Übung ohne Seil-Variante nimmt, was da ist', zielFuerZeile([g('m', true)], ohneVariante, false).id === 'm'
  && zielFuerZeile([], ohneVariante, false) === null);

const s = [{ exerciseId: 'E', withRope: true }, { exerciseId: 'E', withRope: false }, { exerciseId: 'E', withRope: null },
  { exerciseId: 'E' }, { exerciseId: 'F', withRope: true }];
t('Trainings: egal nimmt alle der Übung', zielSessions(s, 'E', null).length === 4);
t('Trainings: ohne Angabe zählt nicht als ohne Seil',
  zielSessions(s, 'E', true).length === 1 && zielSessions(s, 'E', false).length === 1);
// Vorschlag: der nächste Fünfer über der heutigen Quote, 90 bis 100
t('Vorschlag', [null, 0, 27, 84, 89, 90, 94, 95, 99, 100].map(zielVorschlag).join() === '90,90,90,90,90,95,95,100,100,100');

// Hochrechnung: gleiche Fälle wie am iPhone
{
  const h = (mehr) => { const r = hochrechnung({ tage: 30, quote: 70, punkte: 2, ziel: 90, wert: 93, fehlen: 0, ...mehr }); return r.wert + '/' + r.fehlen; };
  t('vor Plan und am Ziel: steht da', h() === '93/0' && h({ wert: 90, punkte: 0 }) === '90/0');
  t('hinter Plan und darunter: steht da', h({ punkte: -3, wert: 80 }) === '80/0');
  t('Frist heute oder vorbei: nichts, auch keine fehlenden Wochen', h({ tage: 0 }) === 'null/0' && h({ tage: -1, wert: null, fehlen: 2 }) === 'null/0');
  t('ohne Quote: nichts', h({ quote: null, punkte: null }) === 'null/0' && h({ quote: null, punkte: null, wert: null, fehlen: 1 }) === 'null/0');
  t('fehlende Wochen bei laufender Frist', h({ wert: null, fehlen: 2 }) === 'null/2');
  t('im Plan, aber unter dem Ziel: schweigt', h({ punkte: 0, wert: 89 }) === 'null/0' && h({ punkte: 5, wert: 60 }) === 'null/0');
  t('hinter Plan, aber am Ziel: schweigt', h({ punkte: -1, wert: 90 }) === 'null/0');
  t('ohne Plan gibt es keinen Satz, dem sie widerspricht', h({ punkte: null, wert: 60 }) === '60/0');
}

// „Erreicht“ ohne Netz
{
  const z = { id: 'z', created_at: 'A', target_rate: 80, due_date: 'F', counting: 'strict', rope: null, note: 'x' };
  let offen = merkeErreicht({}, z, 'T1');
  t('vorgemerkt mit allem, woran man es erkennt', JSON.stringify(offen.z) === JSON.stringify({ id: 'z', created_at: 'A', target_rate: 80, due_date: 'F', counting: 'strict', rope: null, achieved_at: 'T1' }));
  t('noch einmal: der erste Zeitpunkt gilt', merkeErreicht(offen, z, 'T2').z.achieved_at === 'T1');
  t('andere Frist: ein anderes Ziel', merkeErreicht(offen, { ...z, due_date: 'G' }, 'T2').z.achieved_at === 'T2');
  offen = merkeErreicht(offen, { ...z, id: 'y' }, 'T3');
  const lauf = (sende) => erreichtNachtragen({ lies: () => offen, schreib: (x) => { offen = x; }, sende });
  t('Netz weg: alles bleibt', await lauf(async () => ({ error: { message: 'Failed to fetch', code: '' } })) === false && ids(Object.values(offen)) === 'zy');
  const gesendet = [];
  t('Netz da: eingetragen und weg', await lauf(async (x) => { gesendet.push(x.id + x.achieved_at); return { data: {} }; }) && gesendet.join() === 'zT1,yT3' && !Object.keys(offen).length);
  offen = merkeErreicht({}, z, 'T1');
  t('Ziel inzwischen anders (keine Zeile): Vermerk weg', await lauf(async () => ({ data: null, error: null })) && !offen.z);
  offen = merkeErreicht({}, z, 'T1');
  t('abgelehnt: auch weg', await lauf(async () => ({ error: { code: '42501' } })) && !offen.z);
  offen = merkeErreicht({}, z, 'T1');
  await lauf(async () => { offen = merkeErreicht(offen, { ...z, created_at: 'B' }, 'T9'); return {}; });
  t('während des Sendens neu gesetzt und erreicht: bleibt', offen.z?.achieved_at === 'T9');
}
// Neu gesetzt: vier Felder gehen immer zusammen hinaus (E19)
{
  const vor = { target_rate: 80, due_date: '2027-01-31', counting: 'strict', rope: null, note: null, start_rate: 60, created_at: 'A', achieved_at: null };
  t('neue Frist, Quote und Startquote zufällig gleich', JSON.stringify(Object.keys(zielAenderung({ ...vor, due_date: '2027-03-31', created_at: 'B' }, vor)).sort()) === JSON.stringify(['achieved_at', 'created_at', 'due_date', 'start_rate', 'target_rate']));
  const { achieved_at: _, ...ohne } = vor;
  t('„erreicht“ fällt weg, auch wenn es nicht dabeistand', zielAenderung({ ...ohne, created_at: 'B' }, { ...vor, achieved_at: 'T' }).achieved_at === null);
  t('nur die Notiz: sonst nichts', JSON.stringify(zielAenderung({ ...vor, note: 'neu' }, vor)) === '{"note":"neu"}');
}
// Wer Ziele setzen darf (E14): genau can_manage_athlete
{
  const d = (sportler, rest) => darfZiele({ sportler, ich: 'ich', ...rest });
  t('eigenes Profil, ohne Konto selbst angelegt, Admin', d({ id: 'a', auth_user_id: 'ich' }) && d({ id: 'a', created_by_coach_id: 'ich' }) && d({ id: 'a', auth_user_id: 'x' }, { admin: true }));
  t('Trainer: nur mit vollen Rechten', d({ id: 'a', auth_user_id: 'x' }, { trainer: [{ athlete_id: 'a', coach_id: 'ich', is_admin: true }] }) && !d({ id: 'a', auth_user_id: 'x' }, { trainer: [{ athlete_id: 'a', coach_id: 'ich', is_admin: false }, { athlete_id: 'b', coach_id: 'ich', is_admin: true }] }));
  t('selbst angelegt, inzwischen mit eigenem Konto: nein', !d({ id: 'a', auth_user_id: 'x', created_by_coach_id: 'ich' }));
  t('Team eines anderen: nein, auch als Mitglied', !d({ id: 't', type: 'team', created_by_coach_id: 'x' }) && d({ id: 't', type: 'team', created_by_coach_id: 'ich' }));
  t('niemand angemeldet, kein Sportler', !darfZiele({ sportler: { id: 'a' }, ich: null }) && !d(null));
}
console.log(ok + '/' + n + ' bestanden'); process.exit(ok === n ? 0 : 1);
