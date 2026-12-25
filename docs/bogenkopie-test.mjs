// node docs/bogenkopie-test.mjs — welche Übungen ein Wertungsbogen hat, ohne Browser.
import { kopieVon, programForCompetition, mitAltenZeilen, mitKopie, uebungsnummer, gleicheUebungen, alterPlatz, alsPaar, zurKopie } from '../src/lib/bogenkopie.js';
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
const zeilen = [{ code: '4a', name: 'x', points: 4 }, { nr: '1005a', name: 'y', points: 5 }, { edge: 'pre' }, { edge: 'post', cross: 1 }];
t('nur Zeilen: ohne die Randabzüge', codes(programForCompetition({ table1: [], table2: zeilen }, map)) === '4a,1005a');
const ausLeer = programForCompetition({ program_id: 'leer', table1: zeilen }, map);
t('leeres Programm: die Zeilen, Name und Kennung vom Programm', codes(ausLeer) === '4a,1005a' && ausLeer.id === 'leer' && ausLeer.name === 'Leer');
t('Zeilen nur auf dem dritten oder vierten Bogen', codes(programForCompetition({ table1: [{}], table2: null, table3: zeilen }, map)) === '4a,1005a' && codes(programForCompetition({ table4: zeilen }, map)) === '4a,1005a');
t('ein Randabzug mit Punkten ist keine Übung', programForCompetition({ table1: [{ edge: 'pre', points: 3 }] }, map) === null);
t('nirgends Punkte: das leere Programm', programForCompetition({ program_id: 'leer', table1: [{ cross: 1 }] }, map) === map.get('leer'));
t('Übungsnummer: code zuerst, nr nur als Text mit Nummer', [{ code: '1103a', nr: 1 }, { code: ' ', nr: '1103a' }, { nr: ' 2070aa ' }, { nr: 1103 }, { nr: '7' }, { nr: 'Übung' }, { code: '', nr: 2 }, null].map(uebungsnummer).join() === '1103a,1103a,2070aa,,,,,');
{
  // Leeres Programm: der Editor zeigt nur die Ränder. Beim Sichern bleiben die Zeilen, die er nicht zeigt.
  const war = [{ cross: 1 }, null, { bar: 1 }, { edge: 'pre' }], jetzt = [{ edge: 'pre', cross: 2 }, { edge: 'post' }];
  t('leeres Programm: alte Zeilen bleiben', JSON.stringify(mitAltenZeilen(map.get('leer'), war, jetzt)) === JSON.stringify([{ cross: 1 }, null, { bar: 1 }, ...jetzt]));
  t('… sonst gilt, was der Editor hat', mitAltenZeilen(prog, war, jetzt) === jetzt && mitAltenZeilen(map.get('leer'), war, zeilen) === zeilen && mitAltenZeilen(map.get('leer'), null, null).length === 0);
}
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
const nurName = (...x) => x.map(name => ({ name, points: 3 }));
t('nur mit Namen: nach dem Namen', alterPlatz(nurName('Sattelstand', 'Kopfstand', 'Drehsprung'), nurName('Drehsprung', 'sattelstand ', 'Kopfstand')).join() === '2,0,1'
  && alterPlatz(nurName('Sattelstand', 'Kopfstand', 'Drehsprung'), nurName('Sattelstand', 'Drehsprung')).join() === '0,2');

// 5. Zeilen und Kopie gehen als Paar hinaus, wenn am Server inzwischen eine andere Kopie steht
const am = (u, mehr) => ({ pdf_ref: { program_snapshot: u, ...mehr } }), row = { id: 'w', table1: [{ cross: 3 }] };
const wertung = { program_id: 'p', table1: [{ cross: 3 }], table2: [{ bar: 1 }], pdf_ref: { program_snapshot: kopie, program_name: 'Kür alt', endergebnis: 9 } };
t('gleiche Übungen: nur das Geänderte', alsPaar(am(kopie.map(e => ({ ...e, name: 'x' }))), { row, bogen: wertung }) === row);
t('nichts am Server, keine Abzüge dabei: nur das Geänderte', alsPaar(null, { row, bogen: wertung }) === row && alsPaar(am(prog.exercises), { row }) === row && alsPaar({ pdf_ref: null }, { row, bogen: wertung }) === row);
const ganz = alsPaar(am(prog.exercises, { fremd: 7, program_snapshot_at: '2099-01-01T00:00:00Z' }), { row: { ...row, location: 'Ulm' }, bogen: wertung });
t('andere Kopie: die ganze Wertung mit der eigenen', ganz.pdf_ref.program_snapshot === kopie && ganz.table2 === wertung.table2 && ganz.program_id === 'p' && ganz.location === 'Ulm' && ganz.id === 'w');
t('… später als die am Server, Fremdes in pdf_ref bleibt', ganz.pdf_ref.program_snapshot_at > '2099-01-01T00:00:00Z' && ganz.pdf_ref.fremd === 7 && ganz.pdf_ref.endergebnis === 9 && ganz.pdf_ref.program_name === 'Kür alt');
const neuer = { ...wertung, pdf_ref: { ...wertung.pdf_ref, program_snapshot_at: '2026-12-02T00:00:00Z' } };
t('hier absichtlich erneuert: der eigene Zeitpunkt gilt', alsPaar(am(prog.exercises, { program_snapshot_at: '2026-12-01T00:00:00Z' }), { row, bogen: neuer }).pdf_ref.program_snapshot_at === '2026-12-02T00:00:00Z');

// 6. Zeilen der Fassung davor zurück auf die Kopie
const mitId = kopie.map((e, i) => ({ ...e, id: 'x' + i })), z = (cross, exerciseId) => ({ cross, ...(exerciseId ? { exerciseId } : {}) }), rand = { edge: 'pre', cross: 9 };
const lage = (t) => t && t.map(x => (x.edge ? 'R' : '') + (x.cross || 0) + (x.exerciseId || '')).join();
t('nach Platz: die weggefallene letzte kommt wieder', lage(zurKopie(kopie, ex('1a', '3a'), [z(1), z(2), z(3), rand], [z(1), z(5), rand])) === '1,5,3,R9');
t('nach Kennung: jede an ihren Platz', lage(zurKopie(mitId, [mitId[2], mitId[0]], [z(1, 'x0'), z(2, 'x1'), z(3, 'x2')], [z(5, 'x2'), z(1, 'x0'), rand])) === '1x0,2x1,5x2,R9');
t('leere Tabelle, nach Kennung eingetragen', lage(zurKopie(mitId, [mitId[2], mitId[0]], [], [z(5, 'x2'), z(0, 'x0')])) === '0x0,0x1,5x2');
t('Neues ohne Eintrag fällt weg, mit Eintrag nicht', lage(zurKopie(kopie, ex('1a', '2a', '3a', '4a'), [z(1), z(2), z(3)], [z(1), z(2), z(3), z(0)])) === '1,2,3'
  && zurKopie(kopie, ex('1a', '2a', '3a', '4a'), [z(1), z(2), z(3)], [z(1), z(2), z(3), z(1)]) === null);
t('nichts gespeichert, nichts da', lage(zurKopie(kopie, kopie, null, null)) === '0,0,0');
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
