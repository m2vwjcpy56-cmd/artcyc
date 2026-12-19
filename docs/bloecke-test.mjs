// Prüft die Block-Logik gegen das, was die native App rechnet.
// Aufruf:  node docs/bloecke-test.mjs
import {
  zeitText, zeitAbweichung, zeitLesen, blockUebungen, blockIntakt, blockPunkte,
  blockUebungGelungen, blockZaehltEinzeln, laufAbzug, findeUebung,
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

// Programm umsortiert: die Nummer muss gewinnen, nicht die alte Position.
const umsortiert = { exercises: [prog.exercises[3], prog.exercises[2], prog.exercises[0], prog.exercises[1]] };
pruefe('umsortiert folgt der Nummer',
  blockUebungen(umsortiert, block).map(p => p.exercise.code), ['1103a', '', '1240c']);

// Übung gelöscht: sie fällt heraus, wird NICHT durch die Nachbarin ersetzt.
const ohne1240c = { exercises: prog.exercises.filter(e => e.code !== '1240c') };
pruefe('gelöschte Übung fällt raus',
  blockUebungen(ohne1240c, block).map(p => p.exercise.code), ['1103a', '']);
pruefe('nicht mehr intakt', blockIntakt(ohne1240c, block), false);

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

console.log(`\n${ok}/${ok + fehler} bestanden`);
process.exit(fehler ? 1 : 0);
