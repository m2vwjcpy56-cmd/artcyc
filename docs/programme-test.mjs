// node docs/programme-test.mjs — gleiche Programme erkennen und zusammenführen, Sicherung laden.
import { bogenUmhaengen, gleichesProgramm, planProgramDedup, programmVon, programmZeile } from '../src/lib/programme.js';
import { abarbeiten, unterschied } from '../src/lib/warteschlange.js';
let ok = 0, n = 0; const t = (name, ist, soll = true) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

const ue = (code, points, name = 'Übung ' + code) => ({ code, points, name });
const kuer = (id, codes, mehr) => ({ id, name: 'Kür', discipline: '1er', owner_id: 'ich', athlete_id: 'a', exercises: codes.map((c, i) => ue(c, 5 + i)), blocks: [], ...mehr });
const block = (id, mehr) => ({ id, name: id, idx: [0], codes: ['1001a'], ...mehr });

// ── Zusammenführen
{
  const comp = (id, program_id) => ({ id, program_id });
  const alt = kuer('alt', ['1001a', '1002a']), mit = kuer('mit', ['1001a', '1002a'], { blocks: [block('b1'), block('b2')] });
  const frei = (id) => ({ ...kuer(id, ['1001a']), name: 'Anfang', blocks: [block('f' + id, { standalone: true })] });
  const plan = (p, c = [], l = []) => { const r = planProgramDedup(p, c, l, 'ich'); return [[...r.removeIds].sort(), [...r.idMap]]; };
  t('zwei gleiche ohne alles: eines fällt weg', plan([alt, kuer('zwei', ['1001a', '1002a'])])[0].length, 1);
  t('das mit Blöcken bleibt, auch ohne Wettkampf; der Wettkampf hängt danach an ihm', plan([alt, mit], [comp('w', 'alt')]), [['alt'], [['alt', 'mit']]]);
  t('beide mit Blöcken: beide bleiben', plan([mit, kuer('zwei', ['1001a', '1002a'], { blocks: [block('b3')] })]), [[], []]);
  t('eines gefahren, eines mit Blöcken: beide bleiben', plan([alt, mit], [], [{ program_id: 'alt' }]), [[], []]);
  t('ein gefahrenes bleibt vor einem ohne Lauf', plan([alt, kuer('lauf', ['1001a', '1002a'])], [], [{ program_id: 'lauf' }])[0], ['alt']);
  t('zwei gleiche freie Blöcke bleiben beide', plan([frei('x'), frei('y')]), [[], []]);
  t('fremde bleiben unberührt', plan([alt, kuer('fremd', ['1001a', '1002a'], { owner_id: 'du' })]), [[], []]);
  // Dieselbe Regel wie beim Anlegen: 1202f und 1226f sind verschiedene Übungen.
  const [m, w] = [kuer('m', ['1202f', '1001a']), kuer('w', ['1226f', '1001a'])];
  t('andere Nummer bei gleichen Punkten: beide bleiben, benutzt oder nicht', [plan([m, w]), plan([m, w], [comp('c', 'm')]), plan([m, w], [comp('c', 'm'), comp('d', 'w')])], Array(3).fill([[], []]));
  t('andere Übungen, gleiche Summe: beide bleiben', plan([m, { ...kuer('x', ['1300a', '1301a']), exercises: [ue('1300a', 6), ue('1301a', 5)] }], [comp('c', 'm')]), [[], []]);
  t('je zwei davon: von jedem bleibt eines, und die Wettkämpfe hängen am richtigen', plan([m, w, kuer('m2', ['1202F', '1001a']), kuer('w2', ['1226f', '1001a'])], ['m', 'm', 'w', 'w', 'm2', 'w2'].map((x, i) => comp('c' + i, x))), [['m2', 'w2'], [['m2', 'm'], ['w2', 'w']]]);
  t('Nummer nicht gelesen: gleicher Name und gleiche Punkte genügen', plan([m, kuer('ohne', ['', '1001a'])], [comp('c', 'm'), comp('d', 'm'), comp('e', 'ohne')]), [['ohne'], [['ohne', 'm']]]);

  const zeile = (exerciseId) => [{ exerciseId, cross: 1 }, null];
  const c = bogenUmhaengen({ id: 'w', table1: zeile('alt'), table2: zeile('alt'), table3: zeile('alt'), table4: zeile('alt') }, new Map([['alt', 'neu']]));
  t('alle vier Bögen zeigen auf die verbliebene Übung', [c.table1, c.table2, c.table3, c.table4].map(x => x[0].exerciseId + x[0].cross + x[1]), ['neu1null', 'neu1null', 'neu1null', 'neu1null']);
  t('ein fehlender Bogen bleibt null', bogenUmhaengen({ id: 'w', table1: [], table3: null }, new Map([['alt', 'neu']])), { id: 'w', table1: [], table3: null });
}
// ── Gibt es das neue schon?
{
  const da = kuer('da', ['1226f', '1001a']);
  const gleich = (neu, liste = [da]) => gleichesProgramm(liste, neu, 'ich')?.id ?? null;
  t('gleicher Name, gleiche Punkte, andere Nummer: ein anderes Programm', gleich(kuer('neu', ['1202f', '1001a'])), null);
  t('gleiche Nummern: dasselbe, auch mit anderem Namen, Punkten und großen Buchstaben', gleich(kuer('neu', ['1226F', '1001a'], { name: 'X' })), 'da');
  t('fehlt eine Nummer, gelten Name und Punkte', gleich(kuer('neu', ['1226f', ''])), 'da');
  t('… beides muss stimmen', [gleich(kuer('neu', ['1226f', ''], { name: 'X' })), gleich({ ...kuer('neu', ['']), exercises: [ue('', 9), ue('', 1)] })], [null, null]);
  t('anderer Sportler, anderes Konto', [gleich(kuer('neu', ['1226f', '1001a'], { athlete_id: 'b' })), gleich(kuer('neu', ['1226f', '1001a']), [{ ...da, owner_id: 'du' }])], [null, null]);
  const huelle = kuer('h', ['1001a', '1002a', '1003a'], { blocks: [block('f', { standalone: true })] });
  t('ein freier Block ist kein Programm, in beide Richtungen', [gleich(kuer('neu', ['1001a', '1002a', '1003a']), [huelle]), gleich(huelle, [kuer('da', ['1001a', '1002a', '1003a'])])], [null, null]);
}
// ── Sicherungsdatei ohne das Feld blocks
{
  const dort = kuer('00000000-0000-4000-8000-000000000001', ['1001a'], { blocks: [block('b1'), block('b2')] });
  const { blocks, ...ohne } = dort;
  const ops = (neu) => unterschied([dort], neu, 'program', programmZeile);
  t('dasselbe Programm ohne das Feld: nichts zu tun', ops([ohne]), []);
  t('umbenannt: die Blöcke gehen nicht mit', ops([{ ...ohne, name: 'B' }]).map(o => o.row), [{ id: dort.id, name: 'B' }]);
  t('ausdrücklich geleert geht hinaus', ops([{ ...dort, blocks: [] }]).map(o => o.row.blocks), [[]]);
  const neu = [2, 3, 4].map(i => ({ ...(i === 3 ? dort : ohne), id: dort.id.slice(0, -1) + i }));
  let liste = ops([ohne, ...neu]); const pakete = [];
  await abarbeiten({ lies: () => liste, schreib: (l) => { liste = l; }, sende: async (p) => { pakete.push(p.map(o => 'blocks' in o.row)); return null; } });
  t('neue mit und ohne blocks nie im selben Aufruf', [pakete.every(p => new Set(p).size === 1), pakete.flat().length], [true, 3]);
}
{ // Aus dem Bogen gelesen: gehört dem Sportler des Bogens, sonst stünde es bei allen
  const p = { id: 'x', name: '1er', exercises: [] };
  t('neues Programm: der Sportler des Bogens geht mit hinaus', programmZeile(programmVon(p, 'nele')).athlete_id, 'nele');
  t('ergänztes Programm behält seinen, eines ohne bekommt ihn', [programmVon({ ...p, athlete_id: 'tessa' }, 'nele').athlete_id, programmVon({ ...p, athlete_id: null }, 'nele').athlete_id], ['tessa', 'nele']);
  t('kein neues Programm: nichts', [programmVon(null, 'nele'), programmVon(p, null).athlete_id], [null, null]);
}
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
