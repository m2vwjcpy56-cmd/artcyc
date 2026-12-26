// node docs/wertung-test.mjs — Punkte und Abzüge eines Bogens, ohne Browser.
import { randzeile, zaehlendeBoegen, compFinalScore, compTotalDeduction, compExerciseDeductions, compAvgDeductionPerExercise, calcExerciseCompetitionStats, exerciseCompRows, calcDeductionRanking, ohneBlockVersuche, istUebung, schwStufen, nurEndergebnis, ohneBogen, zeileMit, nameOhneDatum, bogenZeichen, wettkampfAbzug, wertungsbild, uebungsZeilen, uebungImWettkampf } from '../src/lib/wertung.js';
import { aelter } from '../src/lib/datum.js';
import { layoutMaute, fillMauteTemplateBytes, MAX_COMPS } from '../src/lib/mauteExport.js';
import { strFromU8, unzipSync } from 'fflate';
import fs from 'node:fs';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

const p = { id: 'p1', name: 'Kür', exercises: [{ name: 'Übung A', code: '1001a', points: 5 }, { name: 'Übung B', code: '1002a', points: 3 }] };   // 8 Punkte
const k = (a, b = 0, rand = 0) => [{ cross: a }, { cross: b }, ...(rand ? [{ edge: 'post', wave: rand }] : [])];
const leer = k(0);
const bogen = (kg, tab, mehr = {}) => ({ id: 'w', kampfgerichte: kg, ...Object.fromEntries(tab.map((x, i) => ['table' + (i + 1), x])), ...mehr });
const ende = (c) => compFinalScore(p, c);
const plaetze = (c) => zaehlendeBoegen(c).map(b => [b.kg, b.platz, b.pauschal]);

// 1. Welche Bögen zählen (Punkt 12) — dieselben Fälle wie in der Selbstprüfung am iPhone
t('zwei KG, beide mit Eingaben: jedes für sich', plaetze(bogen(2, [k(1), k(2)], { t1_schwierigkeit: 1, t2_schwierigkeit: 2 })), [[1, 0, 1], [2, 1, 2]]);
t('nur KG 3 hat etwas eingetragen: sein Bogen zählt', [plaetze(bogen(3, [leer, leer, k(5)])), ende(bogen(3, [leer, leer, k(5)]))], [[[null, 2, 0]], 7.67]);
t('… auch wenn die ersten beiden ganz fehlen', ende(bogen(3, [[], null, k(5)])), 7.67);
t('ein KG, Eingaben nur auf dem zweiten Bogen: der zählt', ende(bogen(1, [[], k(5)])), 7);
t('ein KG, dritter Bogen von früher: der nicht', ende(bogen(1, [[], [], k(5)])), 8);
t('Pauschale von KG 2, nur KG 1 hat Zeichen', ende(bogen(2, [k(1), leer], { t2_schwierigkeit: 2 })), 6.9);
t('Pauschalen 1,0 und 2,0, keine Zeichen', ende(bogen(2, [leer, leer], { t1_schwierigkeit: 1, t2_schwierigkeit: 2 })), 6.5);
t('„Gesamt" kennt nur die erste Pauschale', ende(bogen(2, [k(1), leer], { t2_schwierigkeit: 2, abzug_gesamt: true })), 7.9);
t('„Gesamt" liegt nie auf dem dritten Bogen', ende(bogen(3, [leer, leer, k(5)], { abzug_gesamt: true })), 8);
t('„Gesamt" durch die Zahl der KG', ende(bogen(4, [k(10)], { abzug_gesamt: true })), 7.5);
t('drei KG einzeln', ende(bogen(3, [k(3), k(3), k(6)])), 7.2);
t('ohne Angabe zwei KG', ende({ table1: k(1), table2: k(3) }), 7.6);
t('sauberer Bogen', [ende(bogen(2, [leer, leer])), compTotalDeduction(p, bogen(2, [leer, leer]))], [8, 0]);

// Genau ein halbes Hundertstel wird aufgerundet: (157,82 + 157,85) ÷ 2 = 157,835. Bis 24.12.2026 stand 157,83 da.
{
  const lang = { exercises: [{ name: 'A', code: '1001a', points: 160 }] }, a = (pkt) => [{ schwPct: pkt / 1.6 }];
  t('halbes Hundertstel: 157,84', compFinalScore(lang, bogen(2, [a(2.18), a(2.15)])), 157.84);
  t('… auch beim Abzug', compTotalDeduction(lang, bogen(2, [a(2.18), a(2.15)])), 2.17);
}

// 2. Nur das Endergebnis ist bekannt (Punkt 2)
const nur = (tab, mehr) => bogen(2, tab, { pdf_ref: { endergebnis: '7.35' }, ...mehr });
t('leere Zeilen: das eingetragene Ergebnis gilt', [ende(nur([leer, leer])), compTotalDeduction(p, nur([leer, leer])), compExerciseDeductions(p, nur([leer, leer])), compAvgDeductionPerExercise(p, nur([leer, leer]))], [7.35, null, [], null]);
t('ohne Programm ebenso', [compFinalScore(null, nur([[], []])), compTotalDeduction(null, nur([[], []]))], [7.35, null]);
t('mit Zeichen rechnet der Bogen', ende(nur([k(5), k(5)])), 7);
t('mit Pauschale auch', ende(nur([leer, leer], { t2_schwierigkeit: 1 })), 7.5);
t('weder Ergebnis noch Programm', [compFinalScore(null, bogen(2, [[], []])), nurEndergebnis(bogen(2, [[], []], { pdf_ref: { endergebnis: null } }))], [null, false]);
{
  const kahl = { exercises: [] }, mitEnde = nur([k(1), leer]), ohneEnde = bogen(2, [k(1), leer]), abzug = (c) => [compFinalScore(kahl, c), compTotalDeduction(kahl, c), compExerciseDeductions(kahl, c), compAvgDeductionPerExercise(kahl, c)];
  t('Programm ohne Übungen zählt wie keines: Endergebnis oder nichts, nie −0,1', [abzug(mitEnde), abzug(ohneEnde)], [[7.35, null, [], null], [null, null, [], null]]);
  const drei = [{ points: 5, cross: 3 }, { points: 3 }];
  t('Übungen nur auf dem dritten oder vierten Bogen', [compFinalScore(null, bogen(3, [[], [], drei])), compFinalScore(null, bogen(4, [[], [], [], drei]))], [7.8, 7.85]);
}
t('drei KG, Zeichen nur auf dem dritten Bogen: gerechnet', ende(nur([[], [], k(5)], { kampfgerichte: 3 })), 7.67);
t('Zeichen nur auf einem Bogen, der nicht zählt: das eingetragene Ergebnis gilt', [ende(nur([leer, leer, k(5)])), ende(nur([leer, leer, k(5)], { kampfgerichte: 4, abzug_gesamt: true })), compTotalDeduction(p, nur([leer, leer, k(5)]))], [7.35, 7.35, null]);
t('ein KG, Zeichen auf dem zweiten Bogen: weiter gerechnet', ende(nur([leer, k(5)], { kampfgerichte: 1 })), 7);

// 2b. Weder Bogen noch Endergebnis: nichts gewertet, nicht „volle Punktzahl"
const ohne = (mehr) => bogen(2, [[], null], { pdf_ref: { program_snapshot: p.exercises }, ...mehr });
t('ohne eine einzige Zeile gibt es kein Ergebnis', [ende(ohne()), ende(ohne({ pdf_ref: null, table1: undefined })), compTotalDeduction(p, ohne()), compExerciseDeductions(p, ohne()), compAvgDeductionPerExercise(p, ohne())], [null, null, null, [], null]);
t('eine Pauschale allein ist auch kein Bogen', ende(ohne({ t1_schwierigkeit: 1 })), null);
t('Zeilen auf irgendeinem Bogen reichen', [ohneBogen(ohne()), ohneBogen(ohne({ table3: leer })), ende(ohne({ table3: leer }))], [true, false, 8]);
t('in Statistik und Rangliste zählt er nicht mit', [calcExerciseCompetitionStats({ uci_code: '1001a' }, [], [ohne()]).wettkaempfe, calcDeductionRanking([p], [{ ...bogen(1, [k(5)]), program_id: 'p1' }, { ...ohne(), program_id: 'p1' }], [], [])[0].competitions], [0, 1]);

// 3. Abzug je Übung (Punkt 13)
t('je Übung gemittelt, Randabzug nur in der Summe', [compExerciseDeductions(p, bogen(2, [k(1, 0, 2), k(1, 0, 2)])), compTotalDeduction(p, bogen(2, [k(1, 0, 2), k(1, 0, 2)]))], [[0.2, 0], 1.2]);
t('abgewählte Zeile zählt nicht', compExerciseDeductions(p, bogen(1, [[{ cross: 5, included: false }, { cross: 1 }]])), [0, 0.2]);
t('Programm länger als der Bogen: kein Randabzug an Übung 2', compExerciseDeductions(p, bogen(1, [[{ cross: 1 }, { edge: 'post', wave: 2 }]])), [0.2, 0]);
t('Schwierigkeit vom taktischen Wert', compExerciseDeductions(p, bogen(1, [[{ schwPct: 50, taktischePunkte: 6 }, {}]])), [3, 0]);

// 4. Statistik je Übung (Punkt 14, 18)
const u = { name: 'Egal', uci_code: ' 1001A' };
const stat = (c, ue = u) => calcExerciseCompetitionStats(ue, [], [{ pdf_ref: { program_snapshot: p.exercises }, ...c }]);
t('ein KG, leerer zweiter Bogen: nicht halbiert', stat(bogen(1, [k(4), leer])).cross, 4);
t('drei KG einzeln: alle drei', stat(bogen(3, [k(3), k(3), k(6)])).cross, 4);
t('drei KG gesamt: Summe durch drei', stat(bogen(3, [k(6)], { abzug_gesamt: true })).cross, 2);
const g = stat(bogen(3, [[{ schwPct: 60, schwHits: [10, 50] }, {}]], { abzug_gesamt: true }));
t('Schwierigkeit gesamt: 10 und 50 einzeln', [g.schwPctHist, g.schwPctNonZero, +g.schwPts.toFixed(2)], [{ 10: 1, 50: 1 }, 2, 1]);
t('Stufen: Einzelwerte, Summe, veraltete Einzelwerte, krumm', [schwStufen({ schwPct: 100, schwHits: [50, 50] }), schwStufen({ schwPct: 20 }), schwStufen({ schwPct: 50, schwHits: [10, 10] }), schwStufen({ schwPct: 25 }), schwStufen(null)], [[50, 50], [10, 10], [50], [25], []]);
t('neue Prozentzahl: die Einzelwerte von „Gesamt" gehen mit', [zeileMit({ cross: 1, schwPct: 60, schwHits: [10, 50], taktHits: [6] }, 'schwPct', 50), zeileMit({ taktischePunkte: 6, taktHits: [6, 6] }, 'taktischePunkte', 0), zeileMit({ schwPct: 60, schwHits: [10, 50] }, 'cross', 1)], [{ cross: 1, schwPct: 50, taktHits: [6] }, { taktischePunkte: 0 }, { schwPct: 60, schwHits: [10, 50], cross: 1 }]);
t('nur Endergebnis: die Übung wurde nicht gewertet', [stat({ ...nur([leer, leer]), pdf_ref: { endergebnis: 7, program_snapshot: p.exercises } }).wettkaempfe, exerciseCompRows(u, [p], [{ ...nur([leer, leer]), program_id: 'p1' }]).length], [0, 0]);
t('Zeile „Pro Wettkampf": Zeichen, je KG, höchste Stufe', exerciseCompRows(u, [p], [bogen(2, [[{ cross: 1, schwPct: 10 }], [{ cross: 3 }]], { program_id: 'p1' })]).map(z => [z.sumCross, z.avg.cross, z.maxSchwPct, z.avg.schwPts]), [[4, 2, 10, 0.25]]);
t('Nummer nur, wenn beide eine haben', [istUebung({ name: 'x', uci_code: '1a' }, { name: 'x', code: '2a' }), istUebung({ name: 'Steiger  rw. frh' }, { name: 'steiger rw. frh.', code: '1a', points: 9 }), istUebung({ name: 'Kopfstand.', uci_code: '1a' }, { name: 'kopfstand' }), istUebung({ name: '' }, { name: '' })], [false, true, true, false]);

// 4b. Zwei Wettkämpfe am selben Tag: der später eingetragene ist der letzte (wie am iPhone)
{
  const w = (id, created, date = '2026-01-01') => ({ id, name: id, date, created, kampfgerichte: 1, table1: k(1), pdf_ref: { program_snapshot: p.exercises } });
  const frueh = w('frueh', '2026-01-01T09:00:00.5+00:00'), spaet = w('spaet', '2026-01-01T15:00:00+00:00'), hier = w('hier'), alt = w('alt', '2026-02-01T00:00:00Z', '2025-12-31');
  for (const liste of [[frueh, spaet, hier, alt], [alt, hier, spaet, frueh]]) {
    t('Reihenfolge: Tag, dann eingetragen; noch nicht am Server ist der jüngste', [...liste].sort(aelter).map(x => x.id), ['alt', 'frueh', 'spaet', 'hier']);
    t('Verlauf je Übung ebenso', calcDeductionRanking([], liste, [], [])[0].series.map(x => x.comp.name), ['alt', 'frueh', 'spaet', 'hier']);
    t('„Pro Wettkampf“ neueste zuerst', exerciseCompRows({ uci_code: '1001a' }, [], liste).map(x => x.competition.id), ['hier', 'spaet', 'frueh', 'alt']);
  }
}

// 5. Höchste Abzüge
const rang = calcDeductionRanking([p], [bogen(3, [leer, leer, k(3, 6)], { program_id: 'p1', date: '2026-01-02' }), { ...nur([leer, leer]), program_id: 'p1' }], [{ id: 'x', uci_code: '1002A' }], [{ exerciseId: 'x', entries: ['success', 'fail'] }]);
t('nur KG 3, geteilt durch drei; „nur Endergebnis" zählt nicht mit', rang.map(s => [s.key, +s.avgDeduction.toFixed(3), s.competitions, s.trainingRate]), [['1002a', 0.4, 1, 50], ['1001a', 0.2, 1, null]]);
// Zwei Übungen mit derselben Nummer: die Quote der aktiven, wie am iPhone, egal in welcher Reihenfolge.
const alteUndNeue = [{ id: 'alt', uci_code: '1002a', active: false }, { id: 'neu', uci_code: '1002a', active: true }];
t('Rangliste: aktive vor archivierter', [alteUndNeue, [...alteUndNeue].reverse()].map(ex => calcDeductionRanking([p], [bogen(3, [leer, leer, k(3, 6)], { program_id: 'p1', date: '2026-01-02' })], ex,
  [{ exerciseId: 'alt', entries: ['success'] }, { exerciseId: 'neu', entries: ['success', 'fail'] }]).find(r => r.key === '1002a')?.trainingRate), [50, 50]);
const mitSchw = calcDeductionRanking([p], [bogen(1, [[{ cross: 1, schwPct: 50 }, { cross: 5 }]], { program_id: 'p1' })], [], [])[0];
t('Schwierigkeit zählt mit und entscheidet die Reihenfolge', [mitSchw.key, +mitSchw.avgDeduction.toFixed(3), +mitSchw.series[0].ded.toFixed(3)], ['1001a', 2.7, 2.7]);

// 6. Export in die Vorlage: derselbe Bogen, Stufen einzeln
const vorlage = fs.readFileSync(new URL('../public/wettkampfstatistik-vorlage.xlsm', import.meta.url));
const zellen = (c) => { const x = strFromU8(unzipSync(fillMauteTemplateBytes(new Uint8Array(vorlage), { competitions: [{ name: 'W', date: '2026-01-02', ...c, exercises: p.exercises }] }))['xl/worksheets/sheet1.xml']); return (z) => Number((x.match(new RegExp('<c r="' + z + '"[^>]*>(?:<f[^>]*/>|<f[^>]*>[^<]*</f>)?<v>([^<]*)')) || [])[1]); };
const z3 = zellen(bogen(3, [leer, leer, k(5)]));
t('Vorlage: nur KG 3 erfasst', [z3('E4'), z3('J64')], [5, 7.667]);
const zg = zellen(bogen(2, [[{ schwPct: 60, schwHits: [10, 50] }, {}]], { abzug_gesamt: true }));
t('Vorlage: 10 und 50 einzeln', [zg('I4'), zg('J4')], [1, 1]);

// Ohne Namen geht ein leerer Name und die Art hinaus, übersetzt wird bei der Anzeige (C43)
{
  const ohneNamen = (kind, code, name) => ({ id: kind, kind, date: '2026-10-01', name: '', kampfgerichte: 1, table1: [{ cross: 1 }], pdf_ref: { program_snapshot: [{ code, name, points: 3 }] } });
  const [a] = calcDeductionRanking([], [ohneNamen('wettkampf', '1186a', 'Maute Sprung'), ohneNamen('training', '1186a', 'Maute Sprung')], [], []);
  t('leerer Name und die Art', a.series.map(x => (x.comp.name || '') + '|' + x.comp.kind).sort(), ['|training', '|wettkampf']);
  t('auch die Übung ohne Namen und Nummer bleibt, mit leerem Namen', calcDeductionRanking([], [ohneNamen('wettkampf', '', '')], [], []).map(x => [x.name, x.competitions]), [['', 1]]);
}
// 9. Die Seite eines Wettkampfs (Bauvorlage 10): welche Kacheln, welche Zahlen
{
  const bild = (c, prog = p) => wertungsbild(prog, c), art = (c, prog) => bild(c, prog).art;
  t('Fälle', [art(bogen(2, [k(1), k(2)])), art(bogen(3, [k(1), k(2), leer])), art(bogen(1, [k(1)])), art(bogen(2, [k(1)], { abzug_gesamt: true })), art(nur([leer, leer]), p), art(nur([[], []]), null),
    art(bogen(2, [[], []], { pdf_ref: { endergebnis: 7, aufgestellt: 8 } }), null), art(ohne(), p), art(bogen(2, [[], []]), null)],
  ['einzeln', 'einzeln', 'eins', 'gesamt', 'ergebnis', 'ergebnis', 'pdf', 'ohneBogen', 'leer']);
  t('ohne Angabe zwei Kampfgerichte', [bild({ table1: k(1), table2: k(3) }).n, bild({ table1: k(1), table2: k(3) }).richter.map(r => [r.nr, r.ergebnis, r.abzug])], [2, [[1, 7.8, 0.2], [2, 7.4, 0.6]]]);
  // Kampfgericht 3 hat nichts eingetragen: „–“, im Endergebnis zählt es weiter mit.
  const drei = bogen(3, [k(1), k(2), leer]);
  t('ohne Eintrag steht nichts da, gezählt wird es', [bild(drei).richter.map(r => r.ergebnis), bild(drei).ergebnis, ende(drei)], [[7.8, 7.6, null], 7.8, 7.8]);
  t('nur eine Pauschale ist ein Eintrag', bild(bogen(3, [k(1), leer, k(1)], { t2_schwierigkeit: 1 })).richter.map(r => r.ergebnis), [7.8, 7, 7.8]);
  // Taktisch: Mittel über die Kampfgerichte. Aufgestellt + Taktisch − Abzug = Endergebnis.
  const tak = bogen(4, [[{ taktischePunkte: 5.8, cross: 1 }, {}], [{ cross: 1 }, {}], [{ taktischePunkte: 5.8 }, { wave: 1 }], [{ cross: 1 }, {}]]), b4 = bild(tak);
  t('taktische Punkte gemittelt', [b4.aufgestellt, b4.taktisch, b4.abzug, b4.ergebnis], [8, 0.4, 0.28, 8.13]);
  t('Abzug ist der aus der Statistik', b4.abzug, compTotalDeduction(p, tak));
  const ges = bogen(4, [[{ cross: 4, taktischePunkte: 5.8 }, {}]], { abzug_gesamt: true });
  t('zusammen erfasst: Abzug ganz im Bogen, geteilt oben; taktisch ungeteilt', [bild(ges).bogen.rechnung.abzugGesamt, bild(ges).abzug, bild(ges).taktisch, bild(ges).ergebnis], [0.8, 0.2, 0.8, 8.6]);
  t('nur Endergebnis: keine Nullen', (({ taktisch, abzug, richter, bogen: b }) => [taktisch, abzug, richter, b])(bild(nur([leer, leer]))), [null, null, [], null]);
  t('Programm ohne Zeilen: aufgestellt ja, Ergebnis nein', (({ aufgestellt, ergebnis, abzug }) => [aufgestellt, ergebnis, abzug])(bild(ohne())), [8, null, null]);
  t('Ziel nur, wenn eines eingetragen ist', [bild(bogen(1, [k(1)], { target_score: '7.5' })).ziel, bild(bogen(1, [k(1)], { target_score: 0 })).ziel, bild(bogen(1, [k(1)])).ziel], [7.5, null, null]);
  // Ein Programm ohne Übungen zählt wie keines: nie −0,1 und kein Abzug auf der Seite.
  const ohneUebungen = { id: 'p0', name: 'Leer', exercises: [] };
  t('Programm ohne Übungen', [art(bogen(2, [k(1), k(2)]), ohneUebungen), bild(bogen(2, [k(1), k(2)]), ohneUebungen).abzug, art(nur([k(1)]), ohneUebungen), bild(nur([k(1)]), ohneUebungen).aufgestellt], ['leer', null, 'ergebnis', null]);
  t('nr ist der Listenplatz, eine Übungsnummer dort nicht', uebungsZeilen({ exercises: [{ nr: '1103a', points: 1 }, { nr: 7, points: 1 }] }, bogen(1, [k(1)])).uebungen.map(x => x.nr), [1, 7]);
  const pdf = { pdf_ref: { endergebnis: 120.5, kg1_ausgefahren: 120, kg1_gesamt: 5, kg2_ausgefahren: 121, kg2_gesamt: 4.5 } };
  t('aus dem PDF ohne Programm', [bild(pdf, null).richter, bild(pdf, null).aufgestellt, wettkampfAbzug(null, pdf)], [[{ nr: 1, ergebnis: 120, abzug: 5 }, { nr: 2, ergebnis: 121, abzug: 4.5 }], null, 4.75]);

  // Zeichen eines Bogens: Randabzüge und Einzelwerte aus „Gesamt“ zählen mit, Abgewähltes nicht
  t('Zeichen', bogenZeichen([{ cross: 2, schwPct: 20, schwHits: [10, 10], taktischePunkte: 5.8 }, { wave: 1, schwPct: 50, included: false }, { edge: 'pre', bar: 1 }, { edge: 'post', circle: 1 }], p),
    { cross: 2, wave: 0, bar: 1, circle: 1, schw10: 2, schw50: 0, schw100: 0, takt: 1 });

  // Übungen: rechts der Mittelwert, darunter nur, wer etwas abgezogen hat
  const vier = bogen(4, [[{ wave: 1 }, {}, { edge: 'pre', cross: 1 }], [{ cross: 1 }, {}], [{ wave: 1 }, {}], [{}, {}, {}, { edge: 'post', wave: 2 }]]), z = uebungsZeilen(p, vier);
  t('eine Zahl je Übung, dieselbe wie in der Statistik', [z.uebungen.map(x => x.abzug), compExerciseDeductions(p, vier)], [[0.3, 0], [0.3, 0]]);
  t('je Kampfgericht mit Abzug eine Zeile', z.uebungen.map(x => x.zeilen.map(y => [y.kg, y.abzug])), [[[1, 0.5], [2, 0.2], [3, 0.5]], []]);
  t('vor der ersten und nach der letzten Übung', [z.pre.abzug, z.pre.zeilen[0].kg, z.post.abzug, z.post.zeilen[0].kg], [0.05, 1, 0.25, 4]);
  const eins = uebungsZeilen(p, bogen(1, [[{ cross: 1, schwPct: 10, taktischePunkte: 5.8 }, {}]]));
  t('ein Kampfgericht: ohne KG, Abwertung vom taktischen Wert', [eins.uebungen[0].zeilen[0].kg, eins.uebungen[0].zeilen[0].prozent, eins.uebungen[0].abzug, eins.uebungen[0].takt, eins.pre, eins.post], [null, [10], 0.78, 5.8, null, null]);
  t('zusammen erfasst: der ganze Abzug', uebungsZeilen(p, bogen(4, [[{ wave: 1 }, {}]], { abzug_gesamt: true })).uebungen.map(x => x.abzug), [0.5, 0]);
  t('nichts gewertet: Übungen ohne Zahl', uebungsZeilen(p, ohne()).uebungen.map(x => [x.nr, x.abzug, x.zeilen]), [[1, null, []], [2, null, []]]);
  t('Name ohne Datum', ['Kür 2026 · 20.12.26', 'Pokal 2026', 'Datum/Ort:', ' Kür · Finale ', null].map(nameOhneDatum), ['Kür 2026', 'Pokal 2026', '', 'Kür · Finale', '']);
}

// Auf der Feedback-Seite einer Übung: nur Wettkämpfe, der letzte für sich
{
  const A = { id: 'x', name: 'Übung A', uci_code: '1001a' }, am = (date, kreuze, mehr = {}) => ({ ...bogen(1, [k(kreuze)]), id: date, date, program_id: 'p1', programId: 'p1', ...mehr });
  const drei = [am('2026-10-01', 4), am('2026-12-01', 1), am('2026-12-20', 9, { kind: 'training' })], w = uebungImWettkampf(A, [p], drei);
  t('Anzahl, Schnitt und letzter ohne das Training', [w.n, +w.schnitt.toFixed(2), +w.abzug.toFixed(2), w.letzter.id], [2, 0.5, 0.2, '2026-12-01']);
  t('nur Trainings oder nichts: nichts', [uebungImWettkampf(A, [p], [drei[2]]), uebungImWettkampf(A, [p], []), uebungImWettkampf(A, [p], null)], [null, null, null]);
  const zweimal = { ...p, exercises: [p.exercises[0], p.exercises[0]] }, z = uebungImWettkampf(A, [zweimal], [{ ...drei[1], table1: [{ cross: 1 }, { cross: 1 }] }]);
  t('zweimal im Programm: ein Wettkampf, beide Abzüge', [z.n, +z.abzug.toFixed(2)], [1, 0.4]);
}

{
  // Position 30 hat in der Vorlage keine Zweitzeile, dort stehen die Summen (Zeile 63).
  const ue = (nr, points = 5) => ({ code: nr + 'a', name: 'Übung ' + nr, points });
  const alt = Array.from({ length: 30 }, (_, i) => ue(1001 + i)), neu = [...alt.slice(0, 29), ue(1100, 7)];
  const w = (name, date, exercises) => ({ name, date, kampfgerichte: 1, exercises, table1: exercises.map((_, i) => (i === 29 ? { cross: 3 } : i === 0 ? { cross: 1 } : {})) });
  const comps = [w('Zwei', '2026-04-01', neu), w('Eins', '2026-03-01', alt)], L = layoutMaute(comps);
  t('Übung 30 ersetzt: nichts in Zeile 63, nichts fällt heraus', [L.rows.some(r => r.row > 62), L.dropped.length, L.displaced.map(d => d.wanted)], [false, 0, [30]]);
  const blatt = strFromU8(unzipSync(fillMauteTemplateBytes(fs.readFileSync(new URL('../public/wettkampfstatistik-vorlage.xlsm', import.meta.url)), { competitions: comps }))['xl/worksheets/sheet1.xml']);
  const vorlage = strFromU8(unzipSync(new Uint8Array(fs.readFileSync(new URL('../public/wettkampfstatistik-vorlage.xlsm', import.meta.url))))['xl/worksheets/sheet1.xml']);
  const zelle = (x, ref) => new RegExp('<c r="' + ref + '"[^>]*?(?:/>|>([\\s\\S]*?)</c>)').exec(x)?.[1] || '';
  const formel = (x, ref) => /<f[\s\S]*?(?:\/>|<\/f>)/.exec(zelle(x, ref))?.[0] || '', wert = (ref) => Number(/<v>(.*?)<\/v>/.exec(zelle(blatt, ref))?.[1]);
  t('… A63, C63 und die Summe B63 bleiben, wie sie in der Vorlage stehen', [zelle(blatt, 'A63'), zelle(blatt, 'C63'), formel(blatt, 'B63'), formel(blatt, 'E63'), !!formel(vorlage, 'B63')],
    [zelle(vorlage, 'A63'), zelle(vorlage, 'C63'), formel(vorlage, 'B63'), formel(vorlage, 'E63'), true]);
  t('… das Ergebnis im Blatt ist das der App', [wert('J64'), wert('S64')], [comps[1], comps[0]].map(c => compFinalScore({ exercises: c.exercises }, c)));
  // 59 Zeilen sind das Ende: 30 und 29 andere passen, eine mehr nicht
  const viele = (n) => layoutMaute([w('B', '2026-04-01', Array.from({ length: 30 }, (_, i) => ue(2001 + i)).slice(0, n)), w('A', '2026-03-01', alt)]);
  t('59 Übungen passen, die 60. wird gemeldet', [viele(29).dropped.length, viele(30).dropped.map(d => d.name), viele(30).rows.length], [0, ['Übung 2030'], 59]);
  const lang = Array.from({ length: 17 }, (_, i) => w('W' + (17 - i), `2026-05-${String(17 - i).padStart(2, '0')}`, alt));
  t('17 gewählt: die 15 neuesten, zwei älteste fehlen', [MAX_COMPS, layoutMaute(lang).selected.length, layoutMaute(lang).selected[0].name], [15, 15, 'W3']);
}
{
  // Versuche aus einem gefahrenen Block zählen nicht bei der einzelnen Übung (21.12.2026)
  const s = [{ exerciseId: 'E', entries: ['success'] }, { exerciseId: 'E', entries: ['fail'], blockRunId: 'b' }, { exerciseId: 'E', entries: ['fail'], block_run_id: 'b' }];
  t('ohne Block-Versuche', [ohneBlockVersuche(s).length, ohneBlockVersuche(null), s.length], [1, [], 3]);
  const quote = (x) => calcDeductionRanking([p], [bogen(1, [k(1)], { date: '2026-10-01', program_id: 'p1' })], [{ id: 'E', name: 'Übung A', uci_code: '1001a' }], x)[0].trainingRate;
  t('… auch nicht in „Höchste Abzüge“', quote(s), 100);
}
{
  // Zwei Randabzüge auf derselben Seite zählen zusammen, ein abgewählter gar nicht
  const c = bogen(1, [[...k(0), { edge: 'post', cross: 1 }, { edge: 'post', cross: 1, wave: 1 }, { edge: 'pre', bar: 1, included: false }]]), z = uebungsZeilen(p, c);
  t('zwei Randabzüge nach der letzten Übung: beide zählen', [ende(c), z.post.abzug, z.pre], [7.1, 0.9, null]);
  t('… als eine Zeile', [randzeile(c.table1, 'post'), randzeile(c.table1, 'pre').included, randzeile(k(0), 'pre')], [{ edge: 'post', cross: 2, wave: 1, bar: 0, circle: 0 }, false, null]);
}
// Nur eine Seite hat eine Nummer: Der Name verbindet. Zwei verschiedene Nummern verbindet er nie.
{
  const rangQuote = (nummerBogen, nummerUebung) => { const r = calcDeductionRanking([{ id: 'q', exercises: [{ name: 'Übung A', code: nummerBogen, points: 5 }] }],
    [{ id: 'w', program_id: 'q', date: '2026-10-01', kampfgerichte: 1, table1: [{ cross: 1 }] }], [{ id: 'E', name: 'Übung A', uci_code: nummerUebung }], [{ exerciseId: 'E', entries: ['success', 'fail'] }])[0]; return [r.trainingRate, r.uebungId]; };
  t('Quote über den Namen', [rangQuote('1001a', ''), rangQuote('', '1001a'), rangQuote('1001a', '1002a')], [[50, 'E'], [50, 'E'], [null, null]]);
}
console.log(ok + '/' + n + (ok === n ? ' gut' : ' — FEHLER'));
process.exit(ok === n ? 0 : 1);
