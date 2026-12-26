// node docs/uebungen-test.mjs — Übung ändern: nur Geändertes hinaus, die dritte Kategorie behält ihren Namen.
import { archivierteZu, chatUebung, erfassenListe, kategorien, langeNichtTrainiert, mitAenderungen, nameSchonDa, reglementTreffer, suchwortKurz, trainierteUebungen } from '../src/lib/uebungen.js';
import { readFileSync } from 'node:fs';
import { unterschied } from '../src/lib/warteschlange.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const j = JSON.stringify;

// ── Formular offen, darunter wird neu geladen (ein anderes Gerät war dran).
{
  const offen = { id: '00000000-0000-4000-8000-000000000001', name: 'Drehsprung', uci_code: null, base_code: null, points: 0, active: true, has_rope_variant: false, athlete_id: null };
  const formular = { name: 'Drehsprung', uci_code: null, base_code: null, points: 0, has_rope_variant: false, athlete_id: null };
  const dort = { ...offen, name: 'Drehsprung einfach', has_rope_variant: true, active: false, base_code: 'drehsprung' };
  const hinaus = (neu) => unterschied([dort], [mitAenderungen(dort, formular, { ...formular, ...neu })], 'exercise', (e) => e).map(o => o.row);
  t('nur die Punkte geändert: nur points geht hinaus', j(hinaus({ points: 4.5 })) === j([{ id: offen.id, points: 4.5 }]));
  t('nichts geändert: nichts geht hinaus', hinaus({}).length === 0);
  t('Name geändert: gilt, der Rest bleibt', j(hinaus({ name: 'Sprung' })) === j([{ id: offen.id, name: 'Sprung' }]));
  t('zurückgeändert auf den alten Stand: nicht geändert', hinaus({ name: 'Drehsprung' }).length === 0);
  t('geleert geht als null hinaus', j(unterschied([{ ...dort, uci_code: '1186a' }], [mitAenderungen({ ...dort, uci_code: '1186a' }, { uci_code: '1186a' }, { uci_code: null })], 'exercise', (e) => e)[0].row) === j({ id: offen.id, uci_code: null }));
  t('leer und fehlend ist dasselbe', !('uci_code' in mitAenderungen({ id: 'x' }, { uci_code: undefined }, { uci_code: null })));
}

// ── Karte „Lange nicht trainiert“
{
  const wer = { id: 'a1', konto: 'sein', ich: 'trainer' }, jetzt = Date.parse('2026-12-24');
  const ub = (id, uci_code, owner_id, mehr = {}) => ({ id, name: id, uci_code, owner_id, athlete_id: null, active: true, ...mehr });
  const tr = (exerciseId, date) => ({ athleteId: 'a1', exerciseId, date });
  const karte = (ex, tage, w = wer) => j(langeNichtTrainiert(ex, tage, w, jetzt).map(x => [x.ex.id, x.days]));
  const beide = [ub('x-trainer', '1202f', 'trainer'), ub('x-sein', '1202F', 'sein')];
  t('gestern an seiner, früher an der des Trainers: fehlt', karte(beide, [tr('x-trainer', '2026-11-20'), tr('x-sein', '2026-12-23')]) === '[]');
  t('… lange her: seine steht da, mit dem letzten Tag beider', karte(beide, [tr('x-trainer', '2026-11-24'), tr('x-sein', '2026-11-14')]) === j([['x-sein', 30]]));
  t('hat er keine mit der Nummer: die trainierte', karte(beide.slice(0, 1), [tr('x-trainer', '2026-11-24')]) === j([['x-trainer', 30]]));
  t('hat er sie archiviert: fehlt', karte([beide[0], ub('x-sein', '1202f', 'sein', { active: false })], [tr('x-trainer', '2026-11-24')]) === '[]');
  t('zwei fremde mit derselben Nummer: eine Zeile mit dem letzten Tag', karte([beide[0], ub('y', '1202f', 'zweiter')], [tr('x-trainer', '2026-11-20'), tr('y', '2026-11-24')]) === j([['x-trainer', 30]]) && karte([beide[0], ub('y', '1202f', 'zweiter')], [tr('x-trainer', '2026-11-20'), tr('y', '2026-12-23')]) === '[]');
  t('das Älteste zuerst, ab 14 Tagen', karte([ub('a', '1', 'sein'), ub('b', '2', 'sein'), ub('c', '3', 'sein')], [tr('a', '2026-12-10'), tr('b', '2026-11-24'), tr('c', '2026-12-11')]) === j([['b', 30], ['a', 14]]));
  t('niemand gewählt: jede für sich', karte(beide, [tr('x-trainer', '2026-11-24')], { id: null, konto: null, ich: 'trainer' }) === j([['x-trainer', 30]]));
}

// ── Karte „Erfolgsquote“ (W1): Alte Trainings an der Übung des Trainers zählen bei seiner, sonst
//    steht dieselbe Übung zweimal zur Wahl und jede zeigt nur einen Teil.
{
  const wer = { id: 'mia', konto: null, ich: 'trainer' };
  const ub = (id, code, athlete_id, mehr = {}) => ({ id, name: 'Übung ' + id, uci_code: code, owner_id: 'trainer', athlete_id, active: true, ...mehr });
  const tr = (id, exerciseId, n) => ({ id, exerciseId, date: '2026-12-01', entries: Array(n).fill('fail') });
  const wahl = (ex, tage, w = wer) => j(trainierteUebungen(ex, tage, w).map(x => [x.ex.id, x.attempts, x.trainings.map(s => s.id).join('')]));
  const ihre = [ub('kind', '1202f', 'paul'), ub('sein', '1202F', 'mia'), ub('andere', '1186a', 'mia')];
  t('eine Zeile mit allen Trainings, nicht zwei', wahl(ihre, [tr('a', 'kind', 4), tr('b', 'sein', 3), tr('c', 'andere', 5)]) === j([['sein', 7, 'ab'], ['andere', 5, 'c']]));
  t('verschiedene Nummern nie zusammen, auch bei gleichem Namen', wahl([ub('x', '1', 'mia', { name: 'Steiger' }), ub('y', '2', 'mia', { name: 'Steiger' })], [tr('a', 'x', 2), tr('b', 'y', 1)]) === j([['x', 2, 'a'], ['y', 1, 'b']]));
  t('archiviert bleibt zur Wahl; hat er keine, steht die trainierte da', wahl([ihre[0], ub('sein', '1202f', 'mia', { active: false })], [tr('a', 'kind', 1)]) === j([['sein', 1, 'a']]) && wahl(ihre.slice(0, 1), [tr('a', 'kind', 1)]) === j([['kind', 1, 'a']]));
  // Zwei Trainer, zwei Konten, dieselbe Nummer, und das Team selbst hat keine (W8).
  const fremde = [ub('f1', '1202f', null, { owner_id: 'k1' }), ub('f2', ' 1202F', null, { owner_id: 'k2' }), ub('f3', '1203f', null, { owner_id: 'k2' })];
  const wieF = [tr('a', 'f2', 2), tr('b', 'f1', 3), tr('c', 'f3', 1)];
  t('zwei fremde mit derselben Nummer: eine Zeile, eine andere Nummer für sich', wahl(fremde, wieF) === j([['f1', 5, 'ab'], ['f3', 1, 'c']]));
  t('… die aktive steht da; nur trainierte zählen', wahl([ub('nie', '1202f', null, { owner_id: 'k3' }), { ...fremde[0], active: false }, fremde[1]], wieF.slice(0, 2)) === j([['f2', 5, 'ab']]));
  t('… ohne Nummer jede für sich, auch bei gleichem Namen', wahl([ub('n1', null, null, { owner_id: 'k1', name: 'Kehre' }), ub('n2', '', null, { owner_id: 'k2', name: 'Kehre' })], [tr('a', 'n1', 2), tr('b', 'n2', 1)]) === j([['n1', 2, 'a'], ['n2', 1, 'b']]));
  t('ohne Versuche oder ohne Übung: nicht zur Wahl; niemand gewählt: jede für sich', wahl(ihre, [tr('a', 'sein', 0), tr('b', 'weg', 3)]) === '[]' && wahl(ihre, [tr('a', 'kind', 1), tr('b', 'sein', 2)], { id: null, konto: null, ich: 'trainer' }) === j([['sein', 2, 'b'], ['kind', 1, 'a']]));
}

// ── Freie Übung: Gibt es ihren Namen schon? (E21, Punkt 60)
{
  const wer = { id: 'mia', konto: null, ich: 'trainer' };
  const ub = (id, name, mehr = {}) => ({ id, name, uci_code: null, owner_id: 'trainer', athlete_id: 'mia', active: true, ...mehr });
  const reglement = [{ c: '2186a', d: '2er', n: 'Maute-Sprung' }, { c: '1186a', d: '1er', n: 'Maute-Sprung' }, { c: '1202f', d: '1er', n: 'Drehsprung HR.' }];
  const da = (name, liste = [], mehr = {}, w = wer) => { const { ex = {}, ...sonst } = mehr;
    const r = nameSchonDa(liste, { ...ub('neu', name), ...ex }, w, { reglement, ...sonst }); return r && (r.ex?.id || r.uci.c); };
  t('ohne Groß und klein, Leerzeichen, Punkte und Bindestriche', ['maute sprung', 'Maute–Sprung', ' MAUTE. SPRUNG '].every(x => da(x) === '1186a') && da('Drehsprung HR') === '1202f');
  t('Umlaute, zusammengesetzt oder nicht', da('Uebung') === null && da('U\u0308bung', [ub('a', 'Übung')]) === 'a');
  t('mehrere Disziplinen: die des Sportlers', da('Mautesprung', [], { disziplin: '2er' }) === '2186a' && da('Mautesprung', [], { disziplin: '4er' }) === '2186a');
  t('seine Übung vor dem Reglement, die aktive vor der archivierten', da('Mautesprung', [ub('alt', 'Maute Sprung', { active: false })]) === 'alt' && da('Mautesprung', [ub('alt', 'Maute Sprung', { active: false }), ub('neuer', 'Maute-Sprung', { uci_code: '1186a' })]) === 'neuer');
  t('gelöschte und die anderer Sportler zählen nicht', da('Kehre', [ub('weg', 'Kehre', { deleted_at: '2026-12-01' }), ub('paul', 'Kehre', { athlete_id: 'paul' }), ub('fremd', 'Kehre', { athlete_id: null, owner_id: 'sein' })]) === null);
  t('die des ganzen Kontos zählt', da('Kehre', [ub('alle', 'Kehre', { athlete_id: null })]) === 'alle');
  t('mit Nummer oder Grundübung: kein Hinweis', da('Mautesprung', [], { ex: { uci_code: '1186a' } }) === null && da('Mautesprung', [], { ex: { base_code: 'mautesprung' } }) === null);
  t('umbenannt: nur ein neuer Name, nie die Übung selbst', da('Maute Sprung', [], { war: 'Mautesprung' }) === null && da('Mautesprung', [ub('neu', 'Mautesprung')], { war: 'Sprung', reglement: [] }) === null && da('Mautesprung', [], { war: 'Sprung' }) === '1186a');
  t('leer oder nur Zeichen: kein Hinweis', da(' - ') === null);
}

// ── Reglement-Nummer gewählt, die er schon hat, aber archiviert (A): die alte kommt zurück.
{
  const wer = { id: 'mia', konto: null, ich: 'trainer' };
  const ub = (id, mehr = {}) => ({ id, name: 'Übung ' + id, uci_code: '1124c', owner_id: 'trainer', athlete_id: 'mia', active: false, ...mehr });
  const alt = (liste, gemeint = { uci_code: '1124C ' }, w = wer) => archivierteZu(liste, gemeint, w)?.id || null;
  t('archiviert: die alte', alt([ub('alt')]) === 'alt');
  t('es gibt schon eine aktive: die archivierte bleibt', alt([ub('alt'), ub('neu', { active: true })]) === null);
  t('gelöscht, anderer Sportler, anderes Konto: keine', alt([ub('weg', { deleted_at: '2026-12-01' }), ub('paul', { athlete_id: 'paul' }), ub('fremd', { athlete_id: null, owner_id: 'jemand' })]) === null);
  t('seine vor der des Kontos; nur die des Kontos: die', alt([ub('alle', { athlete_id: null }), ub('alt')]) === 'alt' && alt([ub('alle', { athlete_id: null })]) === 'alle');
  t('die des Kontos nicht, wenn dort schon eine aktive steht', alt([ub('alle', { athlete_id: null }), ub('neu', { athlete_id: null, active: true })]) === null);
  t('seine archivierte trotz einer aktiven des Kontos', alt([ub('alt'), ub('alle', { athlete_id: null, active: true })]) === 'alt');
  t('Grundübung ebenso, ein gleicher Name allein nie', alt([ub('g', { uci_code: null, base_code: 'steiger' })], { base_code: 'steiger' }) === 'g' && alt([ub('n', { uci_code: null, name: 'Kehre' })], { name: 'Kehre' }) === null);
}

// ── Dritte Kategorie
{
  const alt = { category_mode: 3, third_label: 'Mit Trainer', category_order: 'success,fail,third' };
  const k = (modus, name, von = alt, reihe = 'success,fail,third') => kategorien({ modus, name, reihe }, von, 'Gefährlich');
  const zwei = k(2, 'Mit Trainer');
  t('auf zwei gestellt: Name und Reihenfolge bleiben stehen', j(zwei) === j({ ...alt, category_mode: 2 }));
  t('… und zurück auf drei ist alles wieder da', j(k(3, zwei.third_label, zwei)) === j(alt));
  t('leeres Feld: der alte Name gilt', k(3, '  ').third_label === 'Mit Trainer');
  t('gab es keinen: der Vorgabetext', k(3, '', {}).third_label === 'Gefährlich' && k(3, undefined, null).third_label === 'Gefährlich');
  t('ohne Leerzeichen am Rand', k(3, ' Getroffen ').third_label === 'Getroffen');
  t('neue Übung mit zwei Kategorien: kein Name', k(2, 'Gefährlich', null).third_label === null);
}
// ── KI-Coach: nur erlaubte Felder, dritte Kategorie nie ohne Namen
{
  const frei = { name: 'Eigene', uci_code: null, category_mode: 2 }, regel = { ...frei, uci_code: '1103a' };
  t('Besitzer, Sportler, Nummer und Kennung gehen nie mit', j(chatUebung({ id: 'x', owner_id: 'x', athlete_id: 'x', uci_code: '1', deleted_at: 'x', default_series: 6 }, frei, 'G')) === j({ default_series: 6 }));
  t('Name nur bei freien Übungen, nie leer', chatUebung({ name: 'Neu' }, frei, 'G').name === 'Neu' && j([chatUebung({ name: 'Neu' }, regel, 'G'), chatUebung({ name: ' ' }, frei, 'G'), chatUebung(undefined, frei, 'G')]) === '[{},{},{}]');
  t('drei Kategorien ohne Namen: Vorgabe', j(chatUebung({ category_mode: 3 }, regel, 'Gefährlich')) === j({ category_mode: 3, third_label: 'Gefährlich', category_order: null }));
  t('zurück auf zwei: der Name bleibt gemerkt', chatUebung({ category_mode: 2 }, { ...regel, category_mode: 3, third_label: 'Getroffen' }, 'G').third_label === 'Getroffen');
}
// ── Erfassen: „Heute“, „Zuletzt verwendet“, der Rest von A bis Z
{
  const heute = '2026-12-24', wer = { id: 'a1', konto: 'ich', ich: 'ich' };
  const ub = (id, mehr = {}) => ({ id, name: id, uci_code: null, owner_id: 'ich', athlete_id: null, active: true, ...mehr });
  const tr = (exerciseId, date, zeit = null, versuche = 5, mehr = {}) => ({ exerciseId, date, created: zeit && `${date}T${zeit}:00Z`, entries: Array(versuche).fill('success'), ...mehr });
  const liste = (ex, tage, mehr = {}, w = wer, alle = ex) => erfassenListe(ex, alle, tage, w, { heute, ...mehr });
  const namen = (l) => j([l.heute, l.zuletzt, l.rest].map(x => x.map(z => z.ex.id)));
  const acht = 'abcdefgh'.split('').map(x => ub(x));

  t('neues Konto: alles im Rest, A bis Z', namen(liste([ub('c'), ub('a'), ub('b')], [])) === j([[], [], ['a', 'b', 'c']]));
  t('gar keine Übung', namen(liste([], [tr('x', heute)])) === '[[],[],[]]');
  t('Heute: die zuletzt gesicherte oben', namen(liste(acht.slice(0, 3), [tr('a', heute, '09:00'), tr('b', heute, '11:00'), tr('c', heute, '10:00')])) === j([['b', 'c', 'a'], [], []]));
  t('Heute zählt alle Versuche des Tages', liste(acht, [tr('a', heute, '09:00', 5), tr('a', heute, '10:00', 3), tr('a', '2026-12-23', '10:00', 9)]).heute[0].heute === 8);
  const acht_tage = acht.map((e, i) => tr(e.id, `2026-12-${String(10 + i)}`));
  t('höchstens sechs unter „Zuletzt verwendet“, keine doppelt', namen(liste(acht, acht_tage)) === j([[], ['h', 'g', 'f', 'e', 'd', 'c'], ['a', 'b']]));
  t('… und die von heute nimmt keinen der sechs Plätze', namen(liste(acht, [...acht_tage, tr('a', heute)])) === j([['a'], ['h', 'g', 'f', 'e', 'd', 'c'], ['b']]));
  t('ohne Uhrzeit: hier erfasst und noch nicht am Server, das spätere vorn', namen(liste(acht.slice(0, 3), [tr('c', '2026-12-20'), tr('a', '2026-12-20'), tr('b', '2026-12-20')])) === j([[], ['b', 'a', 'c'], []]));
  t('… und vor allem, was am selben Tag schon am Server steht', namen(liste(acht.slice(0, 3), [{ ...tr('c', '2026-12-20'), created: '2026-12-20T18:00:00Z' }, tr('a', '2026-12-20')])) === j([[], ['a', 'c'], ['b']]));
  t('Uhrzeit in anderer Schreibweise', namen(liste(acht.slice(0, 2), [{ ...tr('a', heute), created: `${heute}T10:00:00.5+01:00` }, { ...tr('b', heute), created: `${heute}T09:30:00.123456+00:00` }])) === j([['b', 'a'], [], []]));

  // Ein Block mit vier Übungen darf „Heute“ nicht füllen.
  const block = 'abcd'.split('').map(x => tr(x, heute, '12:00', 1, { blockRunId: 'lauf' }));
  t('Trainings aus einem Block zählen nicht', namen(liste(acht.slice(0, 5), [...block, tr('e', heute, '08:00')])) === j([['e'], [], ['a', 'b', 'c', 'd']]));
  t('… auch nicht bei der Zahl', liste(acht, [...block, tr('a', heute, '08:00', 2)]).heute[0].heute === 2);

  // Angefangene Übungen
  const offen = (zielId, datum = heute, geaendert = 1e9) => ({ zielId, datum, geaendert });
  const mitOffen = liste(acht, [...acht_tage, tr('b', heute, '09:00')], { entwuerfe: [offen('a')] });
  t('angefangen und nie gesichert: oben in „Zuletzt“, nicht in „Heute“', namen(mitOffen) === j([['b'], ['a', 'h', 'g', 'f', 'e', 'd'], ['c']]) && mitOffen.zuletzt[0].offen);
  t('angefangen und heute schon gesichert: oben in „Heute“', namen(liste(acht.slice(0, 2), [tr('a', heute, '09:00'), tr('b', heute, '10:00')], { entwuerfe: [offen('a')] })) === j([['a', 'b'], [], []]));
  t('mehr als sechs angefangen: Die übrigen stehen auch in „Weitere Übungen“ oben', namen(liste(acht, [], { entwuerfe: 'bcdefgh'.split('').map((x, i) => offen(x, heute, 1e9 + i)) })) === j([[], ['h', 'g', 'f', 'e', 'd', 'c'], ['b', 'a']]));
  t('alter Entwurf zu frischem Training: das Datum bleibt das spätere', liste(acht, [tr('a', '2026-12-23')], { entwuerfe: [offen('a', '2026-12-20')] }).zuletzt[0].tag === '2026-12-23');
  t('Entwurf zu einer Übung, die nicht zur Wahl steht', namen(liste(acht.slice(0, 1), [], { entwuerfe: [offen('weg')] })) === j([[], [], ['a']]));

  t('Trainings von morgen stehen nicht unter „Heute“', namen(liste(acht.slice(0, 1), [tr('a', '2026-12-25')])) === j([[], ['a'], []]));
  t('heute gemacht und eines für morgen eingetragen: „Heute“', namen(liste(acht.slice(0, 1), [tr('a', heute), tr('a', '2026-12-25')])) === j([['a'], [], []]));
  t('Suche: alle Zeilen, das zuletzt Benutzte zuerst, dann A bis Z', j(liste([ub('z'), ub('y'), ub('x')], [tr('y', '2026-12-01')]).zeilen.map(z => z.ex.id)) === j(['y', 'x', 'z']));

  // Trainings an der Übung eines anderen Kontos zählen bei SEINER mit derselben Nummer.
  const seine = ub('seine', { uci_code: '1186a' }), fremde = ub('fremde', { uci_code: '1186A', owner_id: 'trainer' });
  t('Training an der Übung des Trainers zählt bei seiner', namen(liste([seine], [tr('fremde', heute)], {}, wer, [seine, fremde])) === j([['seine'], [], []]));
  t('Training an einer unbekannten Übung stört nicht', namen(liste([seine], [tr('nirgends', heute)])) === j([[], [], ['seine']]));
}
// ── Suche im Reglement
{
  const db = [['2104a', '2er'], ['1083a', '1er'], ['1083b', '1er'], ['4001a', '4er']].map(([c, d]) => ({ c, d, n: 'Kehrhang ' + c }));
  const codes = (belegt, d, wieviel) => j(reglementTreffer(db, () => true, new Set(belegt), d, wieviel).map(u => u.c));
  t('eigene Disziplin zuerst', codes([], '1er') === j(['1083a', '1083b', '2104a', '4001a']));
  t('was er schon hat, fehlt', codes(['1083a'], '1er') === j(['1083b', '2104a', '4001a']));
  t('höchstens so viele, die eigene Disziplin fällt nicht heraus', codes([], '1er', 2) === j(['1083a', '1083b']));
  t('höchstens zwanzig', reglementTreffer(Array.from({ length: 50 }, (_, i) => ({ c: String(i), d: '1er' })), () => true, new Set(), '1er').length === 20);
  const viele = [{ c: '1001a', n: 'Reitstand' }, { c: '1002a', n: 'Standsteiger' }, { c: '2001a', n: 'Kopfstand', d: '2er' }, { c: '2002a', n: 'Standwaage', d: '2er' }].map(x => ({ d: '1er', ...x }));
  const mit = (wort, w) => j(reglementTreffer(viele, () => true, new Set(), '1er', w, wort).map(x => x.c));
  t('was mit dem Suchwort anfängt, steht vorn, je Disziplin', mit('STAND hr') === j(['1002a', '1001a', '2002a', '2001a']) && mit('2002') === j(['1001a', '1002a', '2002a', '2001a']));
  t('… und fällt nicht als Erstes heraus', mit('stand', 1) === j(['1002a']) && mit('') === j(['1001a', '1002a', '2001a', '2002a']));
  t('Suchwort wie getippt, ohne Rand', suchwortKurz('  Kehrhang  HR. ') === 'Kehrhang  HR.');
  t('Suchwort ab 40 Zeichen gekürzt', suchwortKurz('a'.repeat(40)) === 'a'.repeat(40) && suchwortKurz('a'.repeat(41)) === 'a'.repeat(40) + '…');
}
// ── Suche: eine umbenannte Übung heißt im Reglement anders. Geprüft wird der Quelltext der Ansichten.
{
  const jsx = readFileSync(new URL('../src/ArtCycCoach.jsx', import.meta.url), 'utf8');
  const ab = (von, bis, start = 0) => { const i = jsx.indexOf(von, start), k = jsx.indexOf(bis, i); if (i < 0 || k < 0) throw new Error('fehlt: ' + von); return jsx.slice(i, k); };
  const helfer = ab('const REGLEMENT_SCHREIBFEHLER', '// gibt es ab iOS Safari') + ab('function localizedExerciseName', 'const DATA_KEY') + ab('function programmTreffer', 'function ExercisePickerSheet')
    + 'const getUciDb = () => activeUciDb, exercisesForAthlete = (e) => e, programmBei = () => true, dbAthletes = [], selectedAthleteId = null, disciplineKey = () => null, suchwortKurz = (s) => s;';
  const db = [['1186a', 'Mautesprung'], ['1186b', 'Mautesprung rückwärts'], ['1104a', 'Kehrhang'], ['1202a', 'Reitzsitz'], ['2104a', 'Kehrhang']].map(([c, n]) => ({ c, n, d: c[0] + 'er', p: 1 }));
  const ub = (id, name, uci_code, active = true) => ({ id, name, uci_code, active });
  const alle = [ub('e1', 'Mein Kunststück', '1186a'), ub('e2', 'Bauchwelle', null), ub('e3', 'Alte Kehre', '1104a', false)];
  const programs = [{ discipline: '1er', exercises: [{ name: 'Mautesprung', code: '1186a' }, { name: 'Eigener Zettel', code: '1202a' }] }];
  const lauf = (teil, aus) => new Function('suche', 'query', 'data', 'exercises', 'programs', 'uebungen', 'liste', 'activeUciDb', 'activeUciByCode', 'reglementTreffer', 'athleteId', `${helfer}${teil}; return ${aus};`);
  const erfassen = lauf(ab("  const q = suche.trim(), wort", '\n\n', jsx.indexOf('function TrainingWahl')), '[eigene.map(z => z.ex.id), programme.map(u => u.c), regeln.map(u => u.c), nirgends]');
  const waehlen = lauf(ab('  const q = query.trim()', '  return (', jsx.indexOf('function ExercisePickerSheet')), '[mine.map(e => e.id), ausProgramm.map(u => u.c), uci.map(u => u.c)]');
  const mit = (f, w) => j(f(w, w, { exercises: alle, programs }, alle, programs, alle.filter(e => e.active), { zeilen: alle.filter(e => e.active).map(ex => ({ ex })) }, db, new Map(db.map(u => [u.c, u])), reglementTreffer, null));
  t('Erfassen: der Reglement-Name findet seine umbenannte, einmal', mit(erfassen, 'mautesprung') === j([['e1'], [], ['1186b'], false]));
  t('Erfassen: eigener Name und Nummer', mit(erfassen, 'kunststück') === j([['e1'], [], [], false]) && mit(erfassen, '1186a') === mit(erfassen, 'kunststück'));
  t('Erfassen: archivierte aus dem Reglement zu haben, unter beiden Namen', mit(erfassen, '1104') === j([[], [], ['1104a'], false]) && mit(erfassen, 'alte kehre') === mit(erfassen, '1104'));
  t('Erfassen: aus dem Programm unter beiden Namen', mit(erfassen, 'reitsitz') === j([[], ['1202a'], [], false]) && mit(erfassen, 'zettel') === mit(erfassen, 'reitsitz'));
  t('Erfassen: „auch im Reglement nicht“ nur ohne jeden Treffer', mit(erfassen, 'gibtsnicht') === j([[], [], [], true]) && mit(erfassen, 'bauch') === j([['e2'], [], [], false]));
  t('Verknüpfen: genauso', mit(waehlen, 'mautesprung') === j([['e1'], [], ['1186b']]) && mit(waehlen, 'kunststück') === j([['e1'], [], []]) && mit(waehlen, 'alte kehre') === j([[], [], ['1104a']]) && mit(waehlen, 'reitsitz') === j([[], ['1202a'], []]));
}
// Kurz nach Mitternacht zählt der Kalendertag
t('14 Tage auch um halb eins', j([new Date(2026, 11, 26, 0, 30), new Date(2026, 11, 26, 23, 30), new Date(2026, 11, 25, 23, 30)].map(jetzt =>
  langeNichtTrainiert([{ id: 'e', name: 'A', uci_code: '1001a', active: true, athlete_id: 'a' }], [{ exerciseId: 'e', date: '2026-12-12' }], { athleteId: 'a' }, +jetzt).map(x => x.days))) === j([[14], [14], []]));
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
