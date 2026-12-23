// Prüft die Block-Logik gegen das, was die native App rechnet.
// Aufruf:  node docs/bloecke-test.mjs
import { bloeckeOhne, sollText, zeitUnlesbar,
  zeitText, zeitAbweichung, zeitLesen, blockUebungen, blockIntakt, blockPunkte, eintragUebung,
  blockUebungGelungen, blockZaehltEinzeln, laufAbzug, findeUebung, planUebung,
} from '../src/lib/bloecke.js';

let ok = 0, fehler = 0;
const pruefe = (name, ist, soll) => {
  const a = JSON.stringify(ist), b = JSON.stringify(soll);
  if (a === b) { ok++; } else { fehler++; console.log(`FEHLER ${name}: ${a} statt ${b}`); }
};

// --- Zeit ---
pruefe('zeitText 45', zeitText(45), '0:45');
pruefe('zeitText 83', zeitText(83), '1:23');
pruefe('zeitText Zehntel', zeitText(83.47, true), '1:23,5');
// Fließkomma: 36,8 ist in Wirklichkeit 36,799999… — Abschneiden zeigte „0:36,7",
// also eine gestoppte Zeit kleiner, als sie war. Gefunden am 19.12.2026.
pruefe('zeitText rundet statt abzuschneiden', zeitText(36.8, true), '0:36,8');
pruefe('zeitText Zehntel schlägt auf die Sekunde um', zeitText(59.97, true), '1:00,0');
pruefe('zeitText ohne Zehntel rundet', zeitText(45.6), '0:46');
pruefe('zeitText leer', zeitText(null), '–');
pruefe('zeitAbweichung schneller', zeitAbweichung(-38.5), '−0:38,5');
pruefe('zeitAbweichung langsamer', zeitAbweichung(3.2), '+0:03,2');
pruefe('zeitLesen Sekunden', zeitLesen('45'), 45);
pruefe('zeitLesen mm:ss', zeitLesen('1:30'), 90);
pruefe('zeitLesen Komma', zeitLesen('1:23,5'), 83.5);
pruefe('zeitLesen leer', zeitLesen(''), null);
pruefe('zeitLesen Unsinn', zeitLesen('abc'), null);

// --- Rubens Erfolgsregel ---
pruefe('sauber = geklappt', blockUebungGelungen({}), true);
pruefe('Kreuz = geklappt', blockUebungGelungen({ cross: 1 }), true);
pruefe('drei Striche = geklappt', blockUebungGelungen({ bar: 3 }), true);
pruefe('Sturz = NICHT', blockUebungGelungen({ circle: 1 }), false);
pruefe('10 % = geklappt („mehr als")', blockUebungGelungen({ schwPct: 10 }), true);
pruefe('50 % = NICHT', blockUebungGelungen({ schwPct: 50 }), false);
pruefe('100 % = NICHT', blockUebungGelungen({ schwPct: 100 }), false);
pruefe('Sturz schlägt alles', blockUebungGelungen({ circle: 1, schwPct: 0 }), false);

// --- Zählt einzeln mit? ---
pruefe('keine Stellungen', blockZaehltEinzeln(null, 3), false);
pruefe('zu wenige', blockZaehltEinzeln([{}, {}], 3), false);
pruefe('vollständig', blockZaehltEinzeln([{}, {}, {}], 3), true);
pruefe('leerer Block', blockZaehltEinzeln([{}], 0), false);

// --- Übungen auflösen ---
const prog = {
  exercises: [
    { code: '1103a', name: 'Sattelstand HR.', points: 5.7 },
    { code: '', name: 'Steuerrohrsteiger', points: 7.0 },
    { code: '1240c', name: 'Kehrstandsteiger Dreh.', points: 8.5 },
    { code: '1236e', name: 'Steuerrohrsteiger Dreh. frh.', points: 8.0 },
  ],
};
const block = { id: 'b1', name: 'Anfang', idx: [0, 1, 2], codes: ['1103a', '', '1240c'], targetSec: 45 };
pruefe('auflösen normal', blockUebungen(prog, block).map(p => p.index), [0, 1, 2]);
pruefe('intakt', blockIntakt(prog, block), true);
pruefe('Punkte', Math.round(blockPunkte(prog, block) * 10) / 10, 21.2);

// Programm umsortiert: die Nummer muss gewinnen, nicht die alte Position. Gefahren wird,
// wie es jetzt im Programm steht — auch wenn der Block noch die alte Reihenfolge trägt.
const umsortiert = { exercises: [prog.exercises[3], prog.exercises[2], prog.exercises[0], prog.exercises[1]] };
pruefe('umsortiert folgt der Nummer, in der Reihenfolge des Programms',
  blockUebungen(umsortiert, block).map(p => [p.index, p.exercise.code]), [[1, '1240c'], [2, '1103a'], [3, '']]);
pruefe('am iPhone verschoben (idx 1, 0): dieselbe Reihenfolge wie im Programm',
  blockUebungen(prog, { idx: [1, 0], codes: ['', '1103a'] }).map(p => p.exercise.code), ['1103a', '']);

// Übung gelöscht: sie fällt heraus, wird NICHT durch die Nachbarin ersetzt.
const ohne1240c = { exercises: prog.exercises.filter(e => e.code !== '1240c') };
pruefe('gelöschte Übung fällt raus',
  blockUebungen(ohne1240c, block).map(p => p.exercise.code), ['1103a', '']);
pruefe('nicht mehr intakt', blockIntakt(ohne1240c, block), false);
pruefe('ein leerer Block ist nicht heil', [{ idx: [], codes: [] }, {}, null].map(b => blockIntakt(prog, b)), [false, false, false]);

// --- Alte Einträge: welche Übung war gemeint? ---
{
  const jetzt = blockUebungen(umsortiert, block);
  const name = (e, n) => eintragUebung(e, n, jetzt).name;
  pruefe('über die Nummer, nicht über die Stelle', name({ code: '1103a', name: 'alt' }, 0), 'Sattelstand HR.');
  pruefe('nicht mehr im Block: der eigene Name', name({ code: '9999z', name: 'Weg' }, 0), 'Weg');
  pruefe('ohne eigene Angaben gilt die Stelle', [name({ cross: 1 }, 1), name({}, 7)], ['Sattelstand HR.', undefined]);
}

// --- Abzüge ---
const uebungen = blockUebungen(prog, block);
// Kreuz (0,2) + Sturz (2,0) + 50 % von 8,5 (4,25) = 6,45
pruefe('Gesamtabzug',
  laufAbzug([{ cross: 1 }, { circle: 1 }, { schwPct: 50 }], uebungen), 6.45);
pruefe('Abzug ohne Stellungen', laufAbzug([], uebungen), 0);

// --- Übung finden ---
const exercises = [
  { id: 'e1', uci_code: '1103a', name: 'Sattelstand HR.', athlete_id: 'a1', owner_id: 'u1' },
  { id: 'e2', uci_code: null, name: 'Steuerrohrsteiger', athlete_id: 'a1', owner_id: 'u1' },
  { id: 'e3', uci_code: '1103a', name: 'Sattelstand HR.', athlete_id: 'a2', owner_id: 'u1' },
  { id: 'e4', uci_code: '9999z', name: 'Fremd', athlete_id: 'a1', owner_id: 'u2' },
];
const f = (o) => (findeUebung(exercises, { ownerId: 'u1', ...o }) || {}).id || null;
pruefe('über die Nummer', f({ code: '1103a', athleteId: 'a1' }), 'e1');
pruefe('richtiger Sportler', f({ code: '1103a', athleteId: 'a2' }), 'e3');
pruefe('ohne Nummer über den Namen', f({ code: '', name: 'Steuerrohrsteiger', athleteId: 'a1' }), 'e2');
pruefe('Name ungleich → nichts', f({ code: '', name: 'Gibts nicht', athleteId: 'a1' }), null);
pruefe('fremde Übung bleibt fremd', f({ code: '9999z', athleteId: 'a1' }), null);
pruefe('leer → nichts', f({ code: '', name: '', athleteId: 'a1' }), null);

// --- Ein Plan, mehrere Sportler: die Zeile meint die Übung dessen, der gerade gewählt ist ---
{
  const ue = (id, athlete_id, uci_code, mehr) => ({ id, owner_id: 't', athlete_id, uci_code, name: 'N ' + id, active: true, ...mehr });
  const alle = [ue('t1', 'trainer', '1103a'), ue('n1', 'nele', ' 1103A'), ue('p1', 'paul', '1103a', { owner_id: 'paul' }), ue('x1', 'fremd', '1103a', { owner_id: 'fremd' }),
    ue('t2', 'trainer', '1186a'), ue('n2', 'nele', '1186a', { active: false }), ue('t3', 'trainer', null, { name: 'Dehnen' }), ue('n3', 'nele', null, { name: 'dehnen ' }),
    ue('k4', null, '1200a'), ue('n4', 'nele', '1200a'), ue('t5', 'trainer', '1300a', { active: false })];
  const p = (id, wer) => planUebung(alle, id, wer, 't')?.id ?? null;
  pruefe('Plan: seine eigene mit derselben Nummer', [p('t1', 'nele'), p('t1', 'paul'), p('n1', 'trainer')], ['n1', 'p1', 't1']);
  pruefe('Plan: für ihn verknüpft bleibt', p('n1', 'nele'), 'n1');
  pruefe('Plan: ohne Nummer zählt der gleiche Name', p('t3', 'nele'), 'n3');
  pruefe('Plan: seine schlägt die des Kontos', [p('k4', 'nele'), p('k4', 'paul')], ['n4', 'k4']);
  pruefe('Plan: hat er keine aktive, bleibt die verknüpfte', [p('t2', 'nele'), p('t2', 'paul')], ['t2', 't2']);
  pruefe('Plan: archiviert oder unbekannt', [p('t5', 'nele'), p('weg', 'nele')], [null, null]);
}

// --- Übung löschen: die Blöcke rücken nach ---
{
  const liste = ['1a', '', '2a', '', '2a', '3a'].map((code, i) => ({ code, name: 'U' + i, points: i }));
  const ohne = (i) => liste.filter((_, k) => k !== i);
  const b = { id: 'b', name: 'B', idx: [1, 2, 3, 5], codes: ['', '2a', '', '3a'], targetSec: 83.5 };
  const nach = (i, block = b) => bloeckeOhne(liste, [block], i)[0];
  const namen = (i, block = b) => blockUebungen({ exercises: ohne(i) }, nach(i, block)).map(u => u.exercise.name);
  pruefe('davor gelöscht: dieselben Übungen, auch ohne Nummer', namen(0), ['U1', 'U2', 'U3', 'U5']);
  pruefe('die Stellen sind nachgezogen', nach(0).idx, [0, 1, 2, 4]);
  pruefe('eine ohne Nummer gelöscht: sie fällt raus, nicht ihre Nachbarin', namen(1), ['U2', 'U3', 'U5']);
  pruefe('die Nummer gibt es doppelt: die andere rückt nicht nach', namen(2), ['U1', 'U3', 'U5']);
  pruefe('dahinter gelöscht: unverändert', nach(5, { ...b, idx: [1], codes: [''] }), { ...b, idx: [1], codes: [''] });
  pruefe('umsortiertes Programm: gerechnet wird mit der gefundenen Stelle', nach(0, { ...b, idx: [0], codes: ['3a'] }).idx, [4]);
  pruefe('fehlte eine schon vorher, bleibt sie im Block', nach(0, { ...b, idx: [9, 2], codes: ['9z', '2a'] }), { ...b, idx: [9, 1], codes: ['9z', '2a'] });
  pruefe('Name und Sollzeit bleiben', [nach(1).name, nach(1).targetSec], ['B', 83.5]);
  pruefe('ohne Blöcke', bloeckeOhne(liste, undefined, 0), []);
  const klein = { id: 'k', idx: [2], codes: ['2a'] };
  pruefe('die letzte Übung des Blocks gelöscht: er bleibt, ist aber nicht heil', bloeckeOhne(liste, [klein], 2).map(x => [x.id, x.codes, blockIntakt({ exercises: ohne(2) }, x)]), [['k', [], false]]);
  pruefe('ein anderer Block bleibt, wie er ist', bloeckeOhne(liste, [klein], 0).map(x => [x.idx, x.codes]), [[[1], ['2a']]]);
}

// --- Sollzeit mit Zehnteln ---
pruefe('Sollzeit: nur krumme zeigen Zehntel', [sollText(90), sollText(83.5), sollText(45), sollText(59.96), sollText(null)], ['1:30', '1:23,5', '0:45', '1:00', '–']);
pruefe('hin und zurück bleibt sie gleich', [90, 83.5, 0.3, 125.1].map(x => zeitLesen(sollText(x))), [90, 83.5, 0.3, 125.1]);
pruefe('unlesbar oder leer', ['1:2x', 'eins', '0', '-5', '', '  ', '45', '1:23,5'].map(zeitUnlesbar), [true, true, true, true, false, false, false, false]);

console.log(`\n${ok}/${ok + fehler} bestanden`);
process.exit(fehler ? 1 : 0);
