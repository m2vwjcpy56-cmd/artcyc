// node docs/bogenkopie-test.mjs — welche Übungen ein Wertungsbogen hat, ohne Browser.
import { kopieVon, programForCompetition, mitKopie, gleicheUebungen, alterPlatz } from '../src/lib/bogenkopie.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const ex = (...c) => c.map(x => ({ code: x, name: 'N' + x, points: Number(x[0]) }));
const codes = (p) => p && p.exercises.map(e => e.code).join();
const prog = { id: 'p', name: 'Kür neu', discipline: '1er', exercises: ex('2a', '1a', '3a') };
const map = new Map([['p', prog], ['leer', { id: 'leer', name: 'Leer', exercises: [] }]]);
const kopie = ex('1a', '2a', '3a');

// 1. Reihenfolge: Kopie, Programm, Zeilen
const bogen = { id: 'w', program_id: 'p', pdf_ref: { program_snapshot: kopie, program_name: 'Kür alt' } };
const p = programForCompetition(bogen, map);
t('Kopie schlägt das heutige Programm', codes(p) === '1a,2a,3a');
t('Name, Kennung und Disziplin vom Programm', p.name === 'Kür neu' && p.id === 'p' && p.discipline === '1er');
t('das Programm selbst bleibt unberührt', codes(prog) === '2a,1a,3a');
t('Programm gelöscht: Kopie mit ihrem Namen', codes(programForCompetition(bogen, new Map())) === '1a,2a,3a' && programForCompetition(bogen, null).name === 'Kür alt');
t('leere Kopie zählt nicht', codes(programForCompetition({ program_id: 'p', pdf_ref: { program_snapshot: [] } }, map)) === '2a,1a,3a');
t('keine Kopie: das Programm', programForCompetition({ program_id: 'p', pdf_ref: null }, map) === prog);
const zeilen = [{ code: '4a', name: 'x', points: 4 }, { nr: '5a', name: 'y', points: 5 }, { edge: 'pre' }, { edge: 'post', cross: 1 }];
t('nur Zeilen: ohne die Randabzüge', codes(programForCompetition({ table1: [], table2: zeilen }, map)) === '4a,5a');
t('leeres Programm: die Zeilen', codes(programForCompetition({ program_id: 'leer', table1: zeilen }, map)) === '4a,5a');
t('nichts da', programForCompetition({ table1: [{}], pdf_ref: { endergebnis: 180 } }, map) === null && programForCompetition(null, map) === null);
t('alte Ablage direkt am Bogen', kopieVon({ program_snapshot: kopie }) === kopie && kopieVon({}) === null && kopieVon(undefined) === null);

// 2. Kopie schreiben
const vorher = { endergebnis: 9, program_snapshot: kopie, program_name: 'Kür alt' };
const neu = mitKopie(vorher, prog);
t('alles andere in pdf_ref bleibt', neu.endergebnis === 9 && neu.program_snapshot === prog.exercises && neu.program_name === 'Kür neu');
t('der Zeitpunkt ist jetzt', Math.abs(Date.parse(neu.program_snapshot_at) - Date.now()) < 5000);
const spaeter = mitKopie({ program_snapshot_at: '2099-01-01T00:00:00Z' }, prog).program_snapshot_at;
t('… und immer später als der letzte, auch als Text (so vergleicht die Datenbank)', spaeter > '2099-01-01T00:00:00Z' && spaeter < '2099-01-01T00:01');
t('ohne pdf_ref', mitKopie(null, prog).program_snapshot === prog.exercises);

// 3. Geändert?
t('anderer Name, mehr Felder: gleich', gleicheUebungen(kopie, kopie.map(e => ({ ...e, name: 'anders', marked: true, id: 'x', code: ' ' + e.code.toUpperCase(), points: String(e.points) }))));
t('andere Reihenfolge, Nummer, Punkte, Anzahl: geändert', !gleicheUebungen(kopie, prog.exercises) && !gleicheUebungen(kopie, ex('1a', '2b', '3a'))
  && !gleicheUebungen(kopie, kopie.map((e, i) => (i ? e : { ...e, points: 1.1 }))) && !gleicheUebungen(kopie, ex('1a', '2a')));

// 4. Neuen Stand übernehmen: Abzüge gehen mit ihrer Übung mit
const platz = (a, b) => alterPlatz(ex(...a), ex(...b)).join();
t('verschoben', platz(['1a', '2a', '3a'], ['3a', '1a', '2a']) === '2,0,1');
t('gelöscht', platz(['1a', '2a', '3a'], ['1a', '3a']) === '0,2');
t('eingefügt: die neue hat keine Abzüge', platz(['1a', '2a', '3a'], ['1a', '9a', '2a', '3a']) === '0,-1,1,2');
t('Nummer berichtigt: bleibt am Platz', platz(['1a', '2a', '3a'], ['1a', '2b', '3a']) === '0,1,2');
t('zweimal dieselbe Übung', platz(['1a', '2a', '1a'], ['1a', '1a', '2a']) === '0,2,1');
t('ohne Nummern: nach Platz', alterPlatz([{}, {}], [{}, {}, {}]).join() === '0,1,-1');
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
