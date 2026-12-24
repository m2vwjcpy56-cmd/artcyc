// Prüft die Programm-Validierung gegen das Reglement.
//
//     node docs/reglement-test.mjs
//
// Die Fälle sind klein und einzeln lesbar: jede Zeile ist eine Übungsfolge und
// die Zahl der Befunde, die dabei herauskommen MUSS. Entsteht beim nächsten
// Reglement eine neue Tabelle, zeigt dieser Lauf sofort, was sich verschoben hat.
//
// Die Tabellen selbst (Folgeübungen, „Einzeln", Schreibfehler) prüft
// `python3 docs/reglement-tabellen.py --check` gegen den ganzen Katalog.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

// uciRules.js zieht supabase.js nach — hier nicht vorhanden und nicht nötig.
const quelle = fs.readFileSync(path.join(REPO, 'src/lib/uciRules.js'), 'utf8')
  .replace(/^import .*supabase\.js.*$/m, 'const supabase = null;');
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'artcyc-')), 'rules.mjs');
fs.writeFileSync(tmp, quelle);
fs.copyFileSync(path.join(REPO, 'src/lib/datum.js'), path.join(path.dirname(tmp), 'datum.js'));
const { validateProgram, disciplineKey, isOnOneWheel2er, ERSTE_AUF_EINEM_RAD_2ER,
        ageClassKey, istSchueler, regelArtikel, AGE_CLASSES } = await import(tmp);

let ok = 0, fehlt = 0;
const pruefe = (name, bedingung, zusatz = '') => {
  if (bedingung) { ok++; console.log(`  ✓ ${name}`); }
  else { fehlt++; console.log(`  ✗ ${name}${zusatz ? '  — ' + zusatz : ''}`); }
};

const befunde = (codes, disc = '2er', age = 'elite') =>
  validateProgram({ discipline: disc, exercises: codes.map(c => ({ code: c, name: c })) },
                  { ageClass: age }).errors;
const zahl = (codes, regel, disc = '2er') => befunde(codes, disc).filter(e => e.rule === regel).length;

// ── 8.2.028 Pflicht-Folgeübungen
console.log('\n8.2.028 — Pflicht-Folgeübung nach einem Übergang');
[
  ['Übergang + richtige Folgeübung', ['2236a', '2161a'], 0],
  ['Übergang + falsche Folgeübung', ['2236a', '2131a'], 1],
  ['Übergang als letzte Übung', ['2131a', '2236a'], 1],
  ['Standdrehung zählt als Folgeübung', ['2236a', '2211a'], 0],
  ['1er: Übergang + richtig', ['1283a', '1226a'], 0],
  ['1er: Übergang + falsch', ['1283a', '1201a'], 1],
  ['1er: Übergang von 2027 + falsch', ['1283c', '1001a'], 1],
  ['1er: Übergang von 2027 + richtig', ['1283c', '1226a'], 0],
  ['Ziel Fronthang schränkt nicht ein', ['1281b', '1001a'], 0],
  ['Einrad-Übergang 2471a richtig', ['2471a', '2426a'], 0],
  ['Einrad-Übergang 2471a falsch', ['2471a', '2161a'], 1],
  ['kein Übergang hinter Übergang', ['1283a', '1286a', '1236a'], 1],
].forEach(([name, codes, soll]) => {
  const ist = zahl(codes, 'follow_up', codes[0][0] === '1' ? '1er' : '2er');
  pruefe(`${name} (${soll})`, ist === soll, `gefunden ${ist}`);
});

// Ein echtes Programm mit acht Übergängen — jede Folgeübung sitzt richtig.
const echtes1er = ['1103a', '1123l', '1284a', '1237a', '1282a', '1248c', '1281a', '1236e',
  '1202f', '1212b', '1217b', '1102a', '1285a', '1249d', '1104o', '1121a', '1105a', '1124c',
  '1203g', '1204d', '1290a', '1229d', '1228e', '1292b', '1238c', '1291a', '1246b', '1239a',
  '1289a', '1247b'];
pruefe('echtes 30er-Programm ohne Befund', befunde(echtes1er, '1er').length === 0,
       JSON.stringify(befunde(echtes1er, '1er').map(e => e.rule)));

// ── 8.1.020 „Einzeln" und Standdrehungen
console.log('\n8.1.020 — „Einzeln" und Standdrehungen');
pruefe('3 × Einzeln sind erlaubt', zahl(['2067a', '2068a', '2069a'], 'too_many_einzeln') === 0);
pruefe('4 × Einzeln sind zu viel', zahl(['2067a', '2068a', '2069a', '2071a'], 'too_many_einzeln') === 1);
pruefe('Übergang „einzeln" zählt nicht mit',
       zahl(['2067a', '2068a', '2069a', '2242a'], 'too_many_einzeln') === 0);
pruefe('„Einzeln" greift ohne deutschen Namen',
       validateProgram({ discipline: '2er', exercises:
         ['2067a', '2068a', '2069a', '2071a'].map(c => ({ code: c, name: 'alone' })) },
         { ageClass: 'elite' }).errors.some(e => e.rule === 'too_many_einzeln'));
pruefe('3 Standdrehungen erlaubt, auch mit je 3 Drehungen',
       zahl(['2215c', '2214c', '2212c'], 'too_many_standdrehung') === 0);
pruefe('4 Standdrehungen sind zu viel',
       zahl(['2215c', '2214c', '2212c', '2211a'], 'too_many_standdrehung') === 1);

// ── Disziplin-Schreibweise: beide Apps schreiben in dieselbe Tabelle
console.log('\nDisziplin — „2er" und „2er Kunstrad" müssen gleich geprüft werden');
pruefe('disciplineKey („2er Kunstrad")', disciplineKey('2er Kunstrad') === '2er');
pruefe('disciplineKey („4er-OB")', disciplineKey('4er-OB') === '4er');
pruefe('disciplineKey (Unsinn)', disciplineKey('Einrad') === null);
[['Einer Kunstradsport Männer', '1er'], ['Zweier-Kunstfahren', '2er'], ['Vierer', '4er'],
 ['sechser einrad', '6er'], ['Einerlei', null], ['1erlei', null], ['', null]].forEach(([wort, soll]) =>
  pruefe(`disciplineKey („${wort}")`, disciplineKey(wort) === soll, String(disciplineKey(wort))));
pruefe('Höchstzahl greift auch bei „Einer Kunstradsport"',
       befunde(Array.from({ length: 31 }, (_, i) => `1${String(100 + i)}a`), 'Einer Kunstradsport')
         .some(e => e.rule === 'count_max'));

// ── 8.2.011 Schlussübungen: 1301 (Einer) und 2250 (Zweier)
console.log('\n8.2.011 — Schlussübungen');
[
  ['als letzte Übung', ['1001a', '1301a'], '1er', 0],
  ['mittendrin', ['1301a', '1001a'], '1er', 1],
  ['letzte Übung vor leeren Zeilen', ['1001a', '1301a', '', ''], '1er', 0],
  ['mittendrin, dahinter erst eine leere Zeile', ['1301a', '', '1001a'], '1er', 1],
  ['direkt vor dem Radwechsel', ['2250a', '2261a'], '2er', 0],
  ['vor dem Radwechsel mit leerer Zeile dazwischen', ['2250a', '', '2261a'], '2er', 0],
  ['Zweier: dahinter leer, dann noch auf zwei Rädern', ['2250a', '', '2001a', '2261a'], '2er', 1],
].forEach(([name, codes, disc, soll]) =>
  pruefe(name, zahl(codes, 'schluss_position', disc) === soll, String(zahl(codes, 'schluss_position', disc))));
const zuViele = ['2067a', '2068a', '2069a', '2071a'];
pruefe('„2er Kunstrad" findet dieselben Befunde wie „2er"',
       zahl(zuViele, 'too_many_einzeln', '2er Kunstrad') === zahl(zuViele, 'too_many_einzeln', '2er'));
pruefe('Höchstzahl greift auch bei „1er Kunstrad"',
       befunde(Array.from({ length: 31 }, (_, i) => `1${String(100 + i)}a`), '1er Kunstrad')
         .some(e => e.rule === 'count_max'));

// ── Radgrenze im 2er
console.log('\n8.2.002 / 8.2.006 — Radzahl');
pruefe(`Grenze steht bei ${ERSTE_AUF_EINEM_RAD_2ER}`, ERSTE_AUF_EINEM_RAD_2ER === 2261);
pruefe('2261 steht auf einem Rad', isOnOneWheel2er({ code: '2261a' }));
pruefe('2250 steht auf zwei Rädern', !isOnOneWheel2er({ code: '2250a' }));
pruefe('ein Radwechsel ist erlaubt',
       zahl(['2001a', '2002a', '2261a', '2262a'], 'wheel_change') === 0);
pruefe('zwei Radwechsel sind einer zu viel',
       zahl(['2001a', '2261a', '2002a', '2262a'], 'wheel_change') === 1);

// ── Altersklassen: fünf Klassen, zwei Grenzsätze
console.log('\n8.1.010 / 8.2.002 / 8.2.003 — Altersklassen');
pruefe('fünf Klassen', AGE_CLASSES.length === 5, AGE_CLASSES.join(', '));
pruefe('U13 ist eine Schülerklasse', istSchueler('u13'));
pruefe('Junioren sind keine Schülerklasse', !istSchueler('junioren'));
pruefe('Alt-Wert „schueler" bleibt eine Schülerklasse', istSchueler(ageClassKey('schueler')));
pruefe('leere Angabe wird Elite', ageClassKey(null) === 'elite');
const einer26 = Array.from({ length: 26 }, (_, i) => `1${String(100 + i)}a`);
pruefe('26 Übungen: für Elite erlaubt',
       !befunde(einer26, '1er', 'elite').some(e => e.rule === 'count_max'));
['u15', 'u13', 'u11'].forEach(k =>
  pruefe(`26 Übungen: für ${k} zu viele`,
         befunde(einer26, '1er', k).some(e => e.rule === 'count_max')));
pruefe('Junioren rechnen wie Elite',
       befunde(einer26, '1er', 'junioren').length === befunde(einer26, '1er', 'elite').length);
pruefe('Schüler dürfen 4 Übungen auf einem Rad',
       !befunde(['2001a', '2261a', '2262a', '2263a', '2264a'], '2er', 'u11')
         .some(e => e.rule === 'two_split_min'));
pruefe('Elite nicht — dort sind 8 das Minimum',
       befunde(['2001a', '2261a', '2262a', '2263a', '2264a'], '2er', 'elite')
         .some(e => e.rule === 'two_split_min'));
pruefe('ein leeres 2er-Programm ist nicht falsch', befunde([], '2er', 'elite').length === 0, JSON.stringify(befunde([], '2er', 'elite')));
pruefe('Übungszahl und Aufteilung: Schüler 8.2.003, sonst 8.2.002', ['count_max', 'two_split_min', 'two_split_max', 'two_split_no_two'].every(r =>
  regelArtikel(r, 'u13') === '8.2.003' && regelArtikel(r, 'schueler') === '8.2.003' && regelArtikel(r, 'junioren') === '8.2.002' && regelArtikel(r) === '8.2.002')
  && regelArtikel('wheel_change', 'u13') === '8.2.006');

// ── Die Vorschau der Übungssuche: was eine Übung an DIESER Stelle anrichten würde
//
// Dieselbe Rechnung wie in UciPicker (Web) und ExerciseSearchPicker (nativ):
// einmal das Programm, wie es ist, einmal mit der Kandidatin an der Zielzeile —
// gemeldet wird nur, was NEU dazukommt. Der Diff ist der heikle Teil: ohne ihn
// würde ein Fehler in Zeile 3 jede Zeile der Suche anstreichen.
console.log('\nÜbungssuche — Vorschau vor dem Antippen');
const signatur = (e) => `${e.rule}|${e.exerciseIndex ?? ''}|${(e.positions || []).join(',')}`;
// Gemeldet wird ein Befund, wenn er NEU dazukommt — oder wenn er ausdrücklich die
// Zielzeile nennt. Das zweite ist nötig, weil eine leere Zeile selbst schon Fehler
// erzeugt: hinter einem Übergang fehlt die Folgeübung, und eine Zeile ohne Nummer
// zählt als „auf zwei Rädern". Ohne diesen Zusatz bliebe die falsche Wahl still,
// weil der Fehler ja vorher auch schon dastand.
const vorschau = (zeilen, zielIndex, code, disc = '2er') => {
  const prog = (xs) => ({ discipline: disc, exercises: xs.map(c => ({ code: c, name: c })) });
  const alt = new Set(validateProgram(prog(zeilen), {}).errors.map(signatur));
  const probe = zeilen.map((z, i) => (i === zielIndex ? code : z));
  // Ein Übergang, auf den noch nichts folgt, ist kein Verstoß der Übung, die man
  // gerade wählt — die Folgeübung kommt in die nächste Zeile, die es noch nicht
  // gibt. Ohne die Ausnahme meldete JEDER Übergang beim Auswählen einen Fehler.
  const fehltNochDahinter = (f) =>
    f.rule === 'follow_up' && (f.positions || []).join() === String(zielIndex + 1);
  return validateProgram(prog(probe), {}).errors
    .filter(f => (!alt.has(signatur(f)) || (f.positions || []).includes(zielIndex + 1))
                 && !fehltNochDahinter(f));
};

// Drei Standdrehungen stehen schon, die letzte Zeile ist noch leer.
const dreiDreh = ['2215c', '2214c', '2212c', ''];
pruefe('vierte Standdrehung wird gemeldet',
       vorschau(dreiDreh, 3, '2211a').some(f => f.rule === 'too_many_standdrehung'));
pruefe('eine andere Übung wird nicht gemeldet',
       vorschau(dreiDreh, 3, '2001a').every(f => f.rule !== 'too_many_standdrehung'));
pruefe('Standdrehung gegen Standdrehung tauschen bleibt still',
       vorschau(['2215c', '2214c', '2212c'], 2, '2211a').length === 0,
       JSON.stringify(vorschau(['2215c', '2214c', '2212c'], 2, '2211a').map(f => f.rule)));

// 8.2.028: hinter einem Übergang muss die passende Folgeübung stehen.
pruefe('falsche Folgeübung hinter dem Übergang wird gemeldet',
       vorschau(['2236a', ''], 1, '2131a').some(f => f.rule === 'follow_up'));
pruefe('richtige Folgeübung bleibt still',
       vorschau(['2236a', ''], 1, '2161a').every(f => f.rule !== 'follow_up'));

// Ein Fehler, der schon vorher drinsteht, darf keine fremde Zeile anstreichen.
const schonKaputt = ['2236a', '2131a', ''];
pruefe('bestehender Fehler färbt nicht jede Kandidatin',
       vorschau(schonKaputt, 2, '2001a').length === 0,
       JSON.stringify(vorschau(schonKaputt, 2, '2001a').map(f => f.rule)));

// 8.2.006: der Radwechsel ist einmalig — zurück auf zwei Räder ist der zweite.
pruefe('zweiter Radwechsel wird gemeldet',
       vorschau(['2001a', '2261a', '2262a', ''], 3, '2002a')
         .some(f => f.rule === 'wheel_change'));

// Leere Zeilen sind Platzhalter, keine Übungen — sonst meldet die Suche Fehler,
// die erst der noch leere Rest des Programms erzeugt.
pruefe('ein Übergang ohne Folgezeile warnt noch nicht',
       vorschau(['2001a', '', ''], 1, '2236a').length === 0,
       JSON.stringify(vorschau(['2001a', '', ''], 1, '2236a').map(f => f.rule)));
pruefe('eine leere Zeile erzeugt keinen Radwechsel',
       vorschau(['2261a', '', ''], 1, '2262a').every(f => f.rule !== 'wheel_change'));
pruefe('aber hinter dem Übergang steht die falsche Übung sehr wohl',
       vorschau(['2236a', '2131a', ''], 1, '2132a').some(f => f.rule === 'follow_up'));
pruefe('ein Übergang als letzte Übung bleibt im Programm ein Fehler',
       validateProgram({ discipline: '2er', exercises: [{ code: '2001a' }, { code: '2236a' }] }, {})
         .errors.some(f => f.rule === 'follow_up'));

// ── Jede Meldung hat einen Text in der Sprache der App und die Zahlen dazu
const woerter = fs.readFileSync(path.join(REPO, 'src/lib/i18n.jsx'), 'utf8');
const { REGEL_TEXT } = await import(tmp);
pruefe('jede Regel hat einen Text in 8 Sprachen', Object.keys(REGEL_TEXT).length === 12 && Object.keys(REGEL_TEXT).every(r => woerter.split(`'${REGEL_TEXT[r]}':`).length === 9));
const vierzig = validateProgram({ discipline: '2er', exercises: Array.from({ length: 40 }, () => ({ code: '2001a' })) }, {}).errors;
pruefe('die Zahlen stehen dabei', vierzig.find(f => f.rule === 'count_max')?.werte?.n === 40 && vierzig.find(f => f.rule === 'duplicate_stem')?.werte?.nr === '2001');

// ── Schreibfehler des Reglements
console.log('\nSuche — die vier Verschreiber in den Übungstabellen');
const jsx = fs.readFileSync(path.join(REPO, 'src/ArtCycCoach.jsx'), 'utf8');
const block = jsx.slice(jsx.indexOf('REGLEMENT_SCHREIBFEHLER = ['), jsx.indexOf('// erzeugt:ende'));
const paare = [...block.matchAll(/\['([^']+)',\s*'([^']+)'\]/g)].map(m => [m[1], m[2]]);
const fold = s => paare.reduce((t, [f, r]) => t.split(f).join(r), String(s).toLowerCase());
pruefe('vier Paare erzeugt', paare.length === 4, `gefunden ${paare.length}`);
[['Reitsitz', 'Frontlenkerstanddrehung 1-fach aus Reitzsitz T (8,8)'],
 ['Reitsitzsteiger', 'Reisitzsteiger rw. frh. / Brustschwebehang R.'],
 ['Seitvorhebehalte', 'Seitvorhabehalte Deutscher Sattellenkerhandstand Einzeln HR.'],
 ['Brustschwebehang', 'Reitsitz rw. / Brustschwegehang R.'],
].forEach(([suche, name]) =>
  pruefe(`„${suche}" findet „${name.slice(0, 32)}…"`, fold(name).includes(fold(suche))));

// ── Der Katalog aus der Datenbank bleibt
// Der eigene Katalog in den Konto-Daten ist fast immer leer. Leer übernommen hieß: zurück auf den
// eingebauten, ohne die neuen Übungen und auf Englisch.
console.log('\nKatalog — eine leere eigene Liste ändert nichts');
const helfer = jsx.match(/^function nimmEigenenKatalog\(.*\}$/m)?.[0] || 'function nimmEigenenKatalog() {}';
const gesetzt = [];
const nimm = new Function('setActiveDb', helfer + '; return nimmEigenenKatalog;')(l => gesetzt.push(l));
[undefined, null, [], [{ c: '1001a' }]].forEach(l => nimm(l));
pruefe('nur eine gefüllte Liste zählt', gesetzt.length === 1 && gesetzt[0][0].c === '1001a');
pruefe('kein Weg daran vorbei', !/setActiveDb\([^)]*uci_custom/.test(jsx) && jsx.split('nimmEigenenKatalog(').length === 6);

fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
console.log(`\n${ok} von ${ok + fehlt} Prüfungen bestanden.`);
process.exit(fehlt ? 1 : 0);
