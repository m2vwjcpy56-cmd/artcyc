// node docs/sichtbar-test.mjs — wessen Daten in der Auswahl und im Papierkorb stehen. Ohne Browser.
import { meinPapierkorb, sichtbareSportler } from '../src/lib/sichtbar.js';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

const sportler = [
  { id: 'fremd', auth_user_id: 'x', created_by_coach_id: 'y' }, { id: 'angelegt', created_by_coach_id: 'ich' },
  { id: 'betreut', auth_user_id: 'z', created_by_coach_id: null }, { id: 'eigen', auth_user_id: 'ich' },
  { id: 'team', type: 'team', created_by_coach_id: 'y' }, { id: 'anderesTeam', type: 'team', created_by_coach_id: 'y' },
];
const trainer = [{ athlete_id: 'betreut', coach_id: 'ich' }, { athlete_id: 'fremd', coach_id: 'y' }];
const teams = [{ team_id: 'team', athlete_id: 'eigen' }, { team_id: 'anderesTeam', athlete_id: 'fremd' }, { team_id: 'fremd', athlete_id: 'eigen' }];
const wer = (ich) => sichtbareSportler(sportler, trainer, teams, ich).map(a => a.id);
t('eigenes Profil zuerst, dann angelegt und betreut, dann eigene Teams', wer('ich'), ['eigen', 'angelegt', 'betreut', 'team']);
t('ohne eigenes Profil keine Teams', wer('y'), ['fremd', 'team', 'anderesTeam']);
t('unbekanntes Konto, nichts geladen', [wer('niemand'), sichtbareSportler(null, null, null, 'ich')], [[], []]);

// Zwei Konten, dieselben Zeilen aus der Datenbank: Jedes sieht nur Seins.
const ids = new Set(wer('ich')), voll = new Set(['eigen', 'angelegt']), mein = (tab, z) => meinPapierkorb(tab, z, 'ich', ids, voll);
for (const tab of ['exercises', 'programs']) {
  t(tab + ': eigene ja, ohne Besitzer und fremde nein, auch bei eigenem Sportler', [mein(tab, { owner_id: 'ich' }), mein(tab, { owner_id: null, athlete_id: 'eigen' }), mein(tab, { owner_id: 'z', athlete_id: 'betreut' })], [true, false, false]);
}
for (const tab of ['sessions', 'competitions', 'feedback_entries']) {
  t(tab + ': eigen, betreut und eigenes Team ja, fremd, fremdes Team und ohne Sportler nein', ['eigen', 'betreut', 'team', 'fremd', 'anderesTeam', null].map(athlete_id => mein(tab, { athlete_id, created_by: 'y' })), [true, true, true, false, false, false]);
}
// can_manage_athlete: Mitglied im Team oder Trainer ohne volle Rechte dürfen das nicht zurückholen.
const vorStunden = (n) => new Date(Date.now() - n * 3600 * 1000).toISOString();
for (const tab of ['goals', 'block_runs']) {
  t(tab + ': nur, wen man verwaltet', ['eigen', 'angelegt', 'betreut', 'team', 'fremd', null].map(athlete_id => mein(tab, { athlete_id, created_by: 'ich', created_at: vorStunden(30) })), [true, true, false, false, false, false]);
}
t('der eigene Block-Lauf am ersten Tag auch beim Team, sonst nichts', [mein('block_runs', { athlete_id: 'team', created_by: 'ich', created_at: vorStunden(2) }), mein('block_runs', { athlete_id: 'team', created_by: 'y', created_at: vorStunden(2) }), mein('goals', { athlete_id: 'team', created_by: 'ich', created_at: vorStunden(2) }), mein('block_runs', { athlete_id: 'fremd', created_by: 'ich', created_at: vorStunden(2) })], [true, false, false, false]);
t('Feedback: auch das selbst geschriebene für Leute aus der Gruppe', [mein('feedback_entries', { athlete_id: 'fremd', created_by: 'ich' }), mein('feedback_entries', { athlete_id: 'fremd', created_by: 'y' }), mein('feedback_entries', { athlete_id: 'eigen', created_by: 'y' })], [true, false, true]);
console.log(ok + '/' + n + (ok === n ? ' gut' : ' — FEHLER')); process.exit(ok === n ? 0 : 1);
