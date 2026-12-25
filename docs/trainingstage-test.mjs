/** Trainingstage: Reihenfolgen, Anzahlen, Seil, Gleichstand. Aufruf: node docs/trainingstage-test.mjs */
import { blockZahlen, einzelne, erstesBestes, filtereTage, gruppiert, nachUebung, tagesZahlen, trainingstage, ueberblick, uebungenAmTag, vierWochen } from '../src/lib/trainingstage.js';

let ok = 0, fehler = 0;
const ist = (name, a, b) => { JSON.stringify(a) === JSON.stringify(b) ? ok++ : (fehler++, console.log(`FEHLER ${name}\n  ist  ${JSON.stringify(a)}\n  soll ${JSON.stringify(b)}`)); };

const s = (id, date, zeit, uebung, entries, mehr = {}) => ({ id, date, created: zeit && `${date}T${zeit}:00Z`, exerciseId: uebung, exerciseName: uebung.toUpperCase(), entries, ...mehr });
const J = 'success', N = 'fail', T = 'third';
const sessions = [
  s('a', '2026-12-22', '17:42', 'steiger', [J, J, N, J, J]),
  s('b', '2026-12-22', '18:05', 'steiger', [N, J, N, J, N]),
  s('c', '2026-12-22', '17:58', 'maute', [J, J, N, J, J, N, J, N], { withRope: true }),
  s('d', '2026-12-24', '18:40', 'lenker', [J, J, N, J], { withRope: false }),
  s('e', '2026-12-24', '18:10', 'maute', [J, N, N, J], { withRope: true }),
  s('f', '2026-12-24', '18:20', 'maute', [J, J, N, J], { withRope: false }),
  s('g', '2026-12-20', '10:00', 'steiger', [J], { blockRunId: 'lauf1' }),
  s('h', '2026-12-19', '10:00', 'steiger', []),
];
const programme = [
  { id: 'p1', date: '2026-12-20', created: '2026-12-20T10:00:00Z' },
  { id: 'p2', date: '2026-12-20', created: '2026-12-20T12:00:00Z' },
  { id: 'p3', date: '' },
];
const bloecke = [
  { id: 'b1', date: '2026-12-18', created: '2026-12-18T10:00:00Z', seconds: 43.1, ok: true, target_seconds: 45 },
  { id: 'b2', date: '2026-12-24', created: '2026-12-24T10:00:00Z', seconds: 43.1, ok: false, target_seconds: 45 },
  { id: 'b3', date: '2026-12-24', created: '2026-12-24T11:00:00Z', seconds: null, ok: null },
];

// Tage: jeder mit Session, Programm oder Block. Der 20. nur mit Programm (die Session dort stammt aus
// einem Block), der 18. nur mit Block, der 19. mit einem Training ohne Versuch.
const tage = trainingstage({ sessions, programme, bloecke });
ist('Tage, neuester zuerst', tage.map(t => t.tag), ['2026-12-24', '2026-12-22', '2026-12-20', '2026-12-19', '2026-12-18']);
ist('Sessions in der Reihenfolge des Trainings', tage[1].sessions.map(x => x.id), ['a', 'c', 'b']);
ist('Programme und Blöcke: neueste zuerst', [tage[2].programme.map(x => x.id), tage[0].bloecke.map(x => x.id)], [['p2', 'p1'], ['b3', 'b2']]);
ist('… auch in der Schreibweise der Datenbank', einzelne([{ block_run_id: 'b' }, { blockRunId: 'b' }, {}, { blockRunId: null }]).length, 2);
ist('Versuche aus Blöcken zählen bei keiner Übung', [einzelne(sessions).length, tage[2].sessions], [7, []]);
ist('Ohne Daten kein Tag', [trainingstage({}), trainingstage({ sessions: [{ id: 'x' }] })], [[], []]);
ist('Eingaben bleiben, wie sie sind', sessions.map(x => x.id).join(''), 'abcdefgh');

// Zahlen je Tag
ist('Serien, Übungen, Versuche', tage.map(tagesZahlen), [
  { serien: 3, uebungen: 2, versuche: 12 }, { serien: 3, uebungen: 2, versuche: 18 }, { serien: 0, uebungen: 0, versuche: 0 },
  { serien: 1, uebungen: 0, versuche: 0 }, { serien: 0, uebungen: 0, versuche: 0 }]);
ist('Summe der Tage ist die Zahl im Kopf', tage.reduce((n, t) => n + t.sessions.length, 0), einzelne(sessions).length);

// Übungen eines Tages
const [maute, lenker] = uebungenAmTag(tage[0].sessions);
ist('Meiste Versuche zuerst', uebungenAmTag(tage[1].sessions).map(u => [u.id, u.geklappt, u.versuche, u.quote]), [['steiger', 6, 10, 60], ['maute', 5, 8, 63]]);
ist('Mit und ohne Seil: zusammen und getrennt', [maute.quote, maute.versuche, maute.teile.map(x => [x.seil, x.geklappt, x.versuche, x.quote])], [63, 8, [[true, 2, 4, 50], [false, 3, 4, 75]]]);
ist('Ein Teil allein ist keine Aufteilung', [lenker.teile, lenker.nurSeil, uebungenAmTag(tage[1].sessions)[1].nurSeil], [[], false, true]);
const gemischt = uebungenAmTag([...tage[0].sessions, s('i', '2026-12-24', '19:00', 'maute', [T], { withRope: null })])[0];
ist('Ohne Angabe steht am Schluss', [gemischt.teile.map(x => x.seil), gemischt.third], [[true, false, null], 1]);
ist('Gleich viele Versuche: nach Namen', uebungenAmTag([s('1', '2026-01-01', '', 'zeder', [J]), s('2', '2026-01-01', '', 'ahorn', [N])]).map(u => u.id), ['ahorn', 'zeder']);
ist('Ohne Versuch keine Quote, am Ende', uebungenAmTag([s('1', '2026-01-01', '', 'leer', []), s('2', '2026-01-01', '', 'x', [N])]).map(u => [u.id, u.quote]), [['x', 0], ['leer', null]]);
ist('Der Name kommt von außen', uebungenAmTag(tage[0].sessions, x => 'Ü ' + x.exerciseId)[0].name, 'Ü maute');

// Filter
ist('Zeitraum', filtereTage(tage, { von: '2026-12-20' }).map(t => t.tag), ['2026-12-24', '2026-12-22', '2026-12-20']);
ist('Eine Übung: ohne Programme und Blöcke', filtereTage(tage, { uebung: 'maute' }).map(t => [t.tag, t.sessions.length, t.programme.length, t.bloecke.length]), [['2026-12-24', 2, 0, 0], ['2026-12-22', 1, 0, 0]]);
ist('Suche trifft auch Blöcke', filtereTage(tage, { passt: (x, art) => art === 'bloecke' && x.id === 'b1' }).map(t => t.tag), ['2026-12-18']);
ist('Kein Treffer', filtereTage(tage, { passt: () => false }), []);

// Abschnitte
ist('Monate', gruppiert(['2026-12-24', '2026-12-01', '2026-11-30', '2025-11-30'], t => t.slice(0, 7)).map(g => [g.schluessel, g.eintraege.length]), [['2026-12', 2], ['2026-11', 1], ['2025-11', 1]]);
ist('Nach Übung: zuletzt trainierte zuerst, je Tag eine Zeile', nachUebung(tage).map(u => [u.id, u.tage.map(t => [t.tag.slice(8), t.quote])]),
  [['maute', [['24', 63], ['22', 63]]], ['lenker', [['24', 75]]], ['steiger', [['22', 60], ['19', null]]]]);

// Gleichstand: die ältere Bestleistung
const kuer = ['2026-12-20', '2026-10-24', '2026-05-02', '2026-09-19'].map((date, i) => ({ c: { id: i, date }, wert: 125 }));
kuer.push({ c: { id: 8, date: '2026-11-14' }, wert: 124.3 }, { c: { id: 9, date: '2025-01-01' }, wert: null }, { c: { id: 10, date: '2026-12-23' }, wert: null });
const u = ueberblick(kuer, { ab12: '2026-06-01', jahr: 2026 });
ist('Fünfmal dasselbe Ergebnis: das älteste', u.bestes.c.date, '2026-05-02');
ist('Schnitt nur aus zwölf Monaten und nur mit Ergebnis', [u.imSchnitt, u.schnitt], [4, 124.825]);
ist('Anzahl zählt auch ohne Ergebnis', [u.anzahl, u.imJahr], [7, 6]);
ist('Letzter, mit und ohne Ergebnis', [u.letzter.c.date, u.letzterMitErgebnis.c.date], ['2026-12-23', '2026-12-20']);
const leer = ueberblick([], { ab12: '2026-06-01', jahr: 2026 });
ist('Nichts da', [leer.bestes, leer.schnitt, leer.letzter, leer.anzahl], [null, null, null, 0]);
ist('Am selben Tag der früher eingetragene', erstesBestes([{ date: '2026-01-01', created: '12' , v: 1 }, { date: '2026-01-01', created: '10', v: 1 }], x => x.v).created, '10');

// Block
const b = blockZahlen(bloecke);
ist('Bestzeit beim ersten Mal', b.bestzeit.id, 'b1');
ist('Ohne Urteil kein Misserfolg', [b.gefahren, b.geklappt, b.beurteilt, b.quote], [3, 1, 2, 50]);
ist('Schnitt und Sollzeit', [b.schnitt, b.sollzeit], [43.1, 45]);
ist('Ein Block ohne jede Zeit', [blockZahlen([bloecke[2]]).bestzeit, blockZahlen([bloecke[2]]).schnitt, blockZahlen([bloecke[2]]).quote, blockZahlen([]).sollzeit], [null, null, null, null]);

// Vier Wochen gegen die vier davor
const w = (...x) => vierWochen(x.map(([date, entries, blockRunId]) => ({ date, entries, blockRunId })), '2026-12-25');
ist('Besser, schlechter, gleich', [w(['2026-12-01', [J, J, N, J]], ['2026-11-20', [J, N]]), w(['2026-12-01', [J, N]], ['2026-11-20', [J, J]]), w(['2026-12-01', [J, N]], ['2026-11-20', [N, J]])],
  [{ quote: 75, richtung: 1 }, { quote: 50, richtung: -1 }, { quote: 50, richtung: 0 }]);
ist('Fünf Punkte sind die Grenze', [w(['2026-12-01', [...Array(11).fill(J), ...Array(9).fill(N)]], ['2026-11-20', [J, N]]).richtung, w(['2026-12-01', [...Array(27).fill(J), ...Array(23).fill(N)]], ['2026-11-20', [J, N]]).richtung], [1, 0]);
ist('Der 28. Tag zählt noch zu jetzt, der 56. noch zu davor, der 57. nicht mehr', [w(['2026-11-27', [J]], ['2026-10-30', [J]]), w(['2026-11-27', [J]], ['2026-10-29', [J]])], [{ quote: 100, richtung: 0 }, { quote: 100, richtung: null }]);
ist('Ohne Vergleich keine Richtung, Blöcke zählen nicht', [w(), w(['2026-11-20', [J]]), w(['2026-12-01', [J], 'lauf'], ['2026-11-20', [J]])], Array(3).fill({ quote: null, richtung: null }));

console.log(`${ok} geprüft, ${fehler} falsch`);
process.exit(fehler ? 1 : 0);
