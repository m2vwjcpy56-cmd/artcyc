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
const ids = new Set(wer('ich')), mein = (tab, z) => meinPapierkorb(tab, z, 'ich', ids);
for (const tab of ['exercises', 'programs']) {
  t(tab + ': eigene ja, ohne Besitzer und fremde nein, auch bei eigenem Sportler', [mein(tab, { owner_id: 'ich' }), mein(tab, { owner_id: null, athlete_id: 'eigen' }), mein(tab, { owner_id: 'z', athlete_id: 'betreut' })], [true, false, false]);
}
for (const tab of ['sessions', 'competitions', 'goals', 'block_runs']) {
  t(tab + ': eigen und betreut ja, fremd und ohne Sportler nein', ['eigen', 'betreut', 'fremd', null].map(athlete_id => mein(tab, { athlete_id, created_by: 'ich' })), [true, true, false, false]);
}
t('Feedback: auch das selbst geschriebene für Leute aus der Gruppe', [mein('feedback_entries', { athlete_id: 'fremd', created_by: 'ich' }), mein('feedback_entries', { athlete_id: 'fremd', created_by: 'y' }), mein('feedback_entries', { athlete_id: 'eigen', created_by: 'y' })], [true, false, true]);
console.log(ok + '/' + n + (ok === n ? ' gut' : ' — FEHLER')); process.exit(ok === n ? 0 : 1);
