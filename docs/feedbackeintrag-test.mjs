// node docs/feedbackeintrag-test.mjs — Feedback ändern sendet nur, was angefasst wurde. Ohne Browser.
import { GESPEICHERT, entwurfAus, formularAus, geaendertesFeedback, istNeu, mitEntwurf, mitWartendem, neuesFeedback, uebungFuer, videoUndNoten, videoVon, einschaetzung, uebungZumFeedback } from '../src/lib/feedbackeintrag.js';
import { abarbeiten, einreihen } from '../src/lib/warteschlange.js';
let ok = 0, n = 0; const t = (name, w, mehr) => { n++; if (w) ok++; else console.log('FALSCH', name, mehr === undefined ? '' : JSON.stringify(mehr)); };
const gleich = (name, a, b) => t(name, JSON.stringify(a) === JSON.stringify(b), a);
const NOTEN = ['r_technik', 'r_programm'], ICH = 'konto-ich';
const ex = { id: 'E1', name: 'Sattelstand', uci_code: '1103a' };
const aus = (e, tag = e.given_on || '2026-12-01') => formularAus(e, NOTEN, tag, ICH);
const patch = (e, aenderung = {}, uebung = null) => { const war = aus(e); return geaendertesFeedback(e, war, { ...war, ...aenderung }, { uebung, ich: ICH }); };

const fremd = { athlete_id: 'A', exercise_ref: null, exercise_name: 'Drehsprung', exercise_code: '1175a', fehlerbild: 'x ', handlungsanweisung: 'y', given_on: null, group_id: 'G', given_by_user: 'konto-anders', given_by: '', r_technik: 3 };
gleich('nichts angefasst: nichts geht hinaus', patch(fremd), {});
gleich('nur der Rat', patch(fremd, { handlung: 'neu ' }), { handlungsanweisung: 'neu' });
gleich('Übung gewählt', patch(fremd, { uebung: ex }, ex), { exercise_ref: 'E1', exercise_name: 'Sattelstand', exercise_code: '1103a', base_code: null });
gleich('Übung absichtlich weg', patch(fremd, { uebung: '' }), { exercise_ref: null, exercise_name: '', exercise_code: '', base_code: null });
gleich('Grundübung geht mit der alten Wahl', patch({ ...fremd, base_code: 'B' }, { uebung: ex }, ex), { exercise_ref: 'E1', exercise_name: 'Sattelstand', exercise_code: '1103a', base_code: null });
const grund = { id: null, name: 'Drehsprung', uci_code: '', base_code: 'DS' };
gleich('Grundübung gewählt: Name und Grundübung', patch(fremd, { uebung: grund }, uebungFuer(grund, [ex])), { exercise_ref: null, exercise_name: 'Drehsprung', exercise_code: '', base_code: 'DS' });
gleich('nur in der Anzeige vorhanden: keine Kennung', patch(fremd, { uebung: { id: 'fbx:1' } }, { id: 'fbx:1', name: 'Kür', uci_code: '' }), { exercise_ref: null, exercise_name: 'Kür', exercise_code: '', base_code: null });
t('Grundübung allein gilt als Übung', aus({ base_code: 'B' }).uebung === GESPEICHERT);
t('ohne Übung steht „Ohne Übung“', aus({}).uebung === '');

t('Geber: ein anderes Konto', aus(fremd).geber === GESPEICHERT);
t('Geber: ich', aus({ given_by_user: ICH }).geber === 'me');
t('Geber: Name ohne Konto', aus({ given_by: 'Gast' }).geber === 'other' && aus({ given_by: 'Gast' }).geberName === 'Gast');
t('Geber: unbekannt bleibt unbekannt', aus({}).geber === GESPEICHERT);
gleich('Geber: auf mich', patch(fremd, { geber: 'me' }), { given_by_user: ICH, given_by: '' });
gleich('Geber: auf einen Namen', patch(fremd, { geber: 'other', geberName: ' Gast ' }), { given_by_user: null, given_by: 'Gast' });
gleich('Geber: Name berichtigt', patch({ given_by: 'Gsat' }, { geberName: 'Gast' }), { given_by_user: null, given_by: 'Gast' });

gleich('Tag geändert', patch(fremd, { datum: '2026-12-24' }), { given_on: '2026-12-24' });
gleich('Tag geleert: der alte bleibt', patch(fremd, { datum: '' }), {});
gleich('Gruppe weg', patch(fremd, { gruppe: '' }), { group_id: null });
gleich('Note geändert, Note weg', patch(fremd, { noten: { r_technik: 0, r_programm: 4 } }), { r_technik: null, r_programm: 4 });

gleich('neu: alle Felder', neuesFeedback({ athlet: 'A', uebung: ex, fehlerbild: ' a', handlung: '', datum: '', gruppe: '', geber: 'me', geberName: 'weg', dartfish: '', noten: { r_technik: 0 } }, { uebung: ex, ich: ICH, heute: '2026-12-23' }),
  { athlete_id: 'A', exercise_ref: 'E1', exercise_name: 'Sattelstand', exercise_code: '1103a', base_code: null, fehlerbild: 'a', handlungsanweisung: '', given_on: '2026-12-23', group_id: null, given_by_user: ICH, given_by: '', dartfish_url: '', r_technik: null });
const regel = { id: 'zufall', name: 'Drehsprung', uci_code: '1175a' };
gleich('aus dem Reglement: nur Name und Nummer', uebungFuer(regel, [ex]), { id: null, name: 'Drehsprung', uci_code: '1175a' });
gleich('aus dem Reglement, der Sportler hat sie: seine', uebungFuer({ ...regel, uci_code: '1103A ' }, [ex]), ex);
gleich('eigene Übung', uebungFuer(ex, [ex]), ex);
gleich('eigene Übung mit Grundübung: beides bleibt', uebungFuer({ ...ex, base_code: 'SS' }, [ex]), { ...ex, base_code: 'SS' });
gleich('eigene ohne Nummer, danach anderer Sportler: nur der Name', uebungFuer({ id: 'E9', name: 'Kür' }, [ex]), { id: null, name: 'Kür' });
t('nichts gewählt', uebungFuer(null, [ex]) === null);

// Entwurf (E3)
const leer = { athlet: 'A', uebung: '', fehlerbild: '', handlung: '', datum: '2026-12-24', gruppe: '', geber: 'me', geberName: '', dartfish: '', noten: { r_technik: 0 } };
t('nur eine Übung gewählt ist kein Entwurf', entwurfAus(leer, { ...leer, uebung: ex }, null) === null);
gleich('Text ist einer, die Übung ohne Ballast', entwurfAus(leer, { ...leer, uebung: { ...ex, points: 5 }, fehlerbild: 'Knie' }, null)?.uebung, { id: 'E1', name: 'Sattelstand', uci_code: '1103a' });
const da = aus(fremd), aenderung = entwurfAus(da, { ...da, handlung: 'neu', noten: { ...da.noten, r_programm: 2 } }, fremd);
gleich('beim Ändern nur das Geänderte', aenderung, { handlung: 'neu', noten: { r_programm: 2 } });
t('unverändert: keiner', entwurfAus(da, da, fremd) === null);
const inzwischen = { ...fremd, fehlerbild: 'am iPhone berichtigt' }, form = mitEntwurf(aus(inzwischen), aenderung);
gleich('was dort inzwischen anders ist, bleibt', geaendertesFeedback(inzwischen, aus(inzwischen), form, { uebung: null, ich: ICH }), { handlungsanweisung: 'neu', r_programm: 2 });

// Warteschlange (E3)
const fb = (id, mehr) => ({ id, athlete_id: 'A', fehlerbild: id, given_on: '2026-12-20', created_at: '2026-12-20T10:00:00Z', ...mehr });
const op = (action, row, mehr) => ({ entity: 'feedback', action, row, ...mehr });
const liste = [fb('1'), fb('2', { given_on: '2026-12-19' })];
const ids = (l) => l.map(f => f.id).join('');
gleich('ohne Wartendes bleibt die Liste, wie sie ist', mitWartendem(liste, [op('x', {}, { entity: 'session' })], ['A']), liste);
const neuDa = mitWartendem(liste, [op('upsert', { id: '3', athlete_id: 'A', given_on: '2026-12-24', fehlerbild: 'neu' }), op('upsert', { id: '4', athlete_id: 'B', given_on: '2026-12-24' })], ['A'], '2026-12-24T09:00:00Z');
t('neues Feedback steht oben und wartet, fremde nicht', ids(neuDa) === '312' && neuDa[0].wartet === true && neuDa[0].created_at === '2026-12-24T09:00:00Z' && !neuDa[1].wartet, neuDa);
const geaendert = mitWartendem(liste, [op('update', { id: '2', handlungsanweisung: 'Rat' }), op('update', { id: 'weg', fehlerbild: 'x' })], ['A']);
t('Änderung liegt darüber, der Rest der Zeile bleibt', ids(geaendert) === '12' && geaendert[1].handlungsanweisung === 'Rat' && geaendert[1].fehlerbild === '2' && geaendert[1].wartet === true, geaendert);
t('Gelöschtes ist weg, abgelehnt heißt so', ids(mitWartendem(liste, [op('delete', { id: '1' })], ['A'])) === '2' && mitWartendem(liste, [op('update', { id: '1' }, { abgelehnt: { code: '42501' } })], ['A'])[0].wartet === 'abgelehnt');
t('an einen anderen Sportler gegeben: hier weg', ids(mitWartendem(liste, [op('update', { id: '1', athlete_id: 'B' })], ['A'])) === '2');
t('gesendet: das Schild fällt weg', !mitWartendem(neuDa, [], ['A'])[0].wartet);
let q = einreihen([], [op('upsert', { id: '3', athlete_id: 'A', fehlerbild: 'neu', handlungsanweisung: '' })]);
q = einreihen(q, [op('update', { id: '3', handlungsanweisung: 'Rat' })]);
t('neu und gleich geändert: eine Zeile', q.length === 1 && q[0].action === 'upsert' && q[0].row.fehlerbild === 'neu' && q[0].row.handlungsanweisung === 'Rat', q);
q = einreihen(q, [op('update', { id: '1', given_on: '2026-12-01' })]);
q = einreihen(q, [{ entity: 'exercise', action: 'upsert', row: { id: 'E' } }]);
t('die Übung geht vor dem Feedback', q[0].entity === 'exercise', q);
const gesandt = []; await abarbeiten({ lies: () => q, schreib: (l) => { q = l; }, sende: async (p) => { gesandt.push(...p); return null; } });
gleich('die Änderung geht nur mit ihrem Feld hinaus', gesandt.find(o => o.action === 'update').row, { id: '1', given_on: '2026-12-01' });
t('danach ist nichts mehr offen', q.length === 0 && gesandt.length === 3);

// Zugeklappte Zeile „Weitere Angaben“
const zeile = (dartfish, noten = {}) => videoUndNoten({ dartfish, noten }, [{ key: 'r_technik', label: 'Technik' }, { key: 'r_programm', label: 'Programm' }], (k) => k);
gleich('leer: nur die Wörter', zeile(' ', { r_technik: 0 }), ['feedback.video', 'fb.assessment']);
gleich('ausgefüllt: der Link und die Noten', zeile('https://www.dartfish.tv/v/12', { r_technik: 3, r_programm: 1 }), ['dartfish.tv/v/12', 'Technik 3/4 · Programm 1/4']);
gleich('nur eins davon: das andere bleibt das Wort', [zeile('vimeo.com/7')[1], zeile('', { r_programm: 4 })[0]], ['fb.assessment', 'feedback.video']);
t('langer Link gekürzt', zeile('https://example.org/' + 'x'.repeat(80))[0].length === 30);

// Neu (E6)
const am = (created_at, created_by, given_by_user = created_by) => istNeu({ created_at, created_by, given_by_user }, '2026-12-20T10:00:00Z', ICH);
t('fremdes von danach ist neu, von davor nicht', am('2026-12-21T10:00:00Z', 'anders') && am('2026-12-21T10:00:00Z', null) && !am('2026-12-19T10:00:00Z', 'anders'));
t('das eigene ist nie neu', !am('2026-12-21T10:00:00Z', ICH));
// Über den Aushang (QR-Code) bin ich der Ersteller, geschrieben hat es jemand ohne Konto.
t('über den Aushang ist es neu, auch wenn ich ihn angelegt habe', am('2026-12-21T10:00:00Z', ICH, null) && !am('2026-12-19T10:00:00Z', ICH, null));
t('beim ersten Besuch ist nichts neu', !istNeu({ created_at: '2026-12-21T10:00:00Z' }, null, ICH));

// Video: nur ganze Adressen mit http oder https (Bauvorlage 13.1)
const v = (dartfish_url) => videoVon({ dartfish_url });
gleich('Video mit Adresse der Seite', [v(' https://www.youtube.com/watch?v=1 '), v('http://dartfish.tv/v/12')], [{ href: 'https://www.youtube.com/watch?v=1', host: 'youtube.com' }, { href: 'http://dartfish.tv/v/12', host: 'dartfish.tv' }]);
gleich('kein Video: leer, ohne http, anderes', [v(''), v(null), videoVon(null), v('vimeo.com/7'), v('javascript:alert(1)'), v('data:text/html,x'), v('ftp://a.de/x'), v('https://'), v('siehe Handy')], Array(9).fill(null));
gleich('gezeigt wird, wohin es wirklich geht', v('https://youtube.com@example.org/x').host, 'example.org');

// Einschätzung
const KAT = ['r_technik', 'r_ausfuehrung', 'r_programm'];
gleich('Schnitt über alle Noten, nicht über die Kategorien', einschaetzung([{ r_technik: 4, r_ausfuehrung: 1 }, { r_technik: 4 }, { r_technik: 0, r_ausfuehrung: null }], KAT), { noten: [{ key: 'r_technik', wert: 4 }, { key: 'r_ausfuehrung', wert: 1 }], schnitt: 3 });
gleich('ohne Noten: nichts', [einschaetzung([{}], KAT), einschaetzung([], KAT)], Array(2).fill({ noten: [], schnitt: 0 }));

// Zur Übung: nur eine aus der Liste dieses Sportlers
const L = [{ id: 'alt', name: 'Steiger', uci_code: '1100a', active: false }, { id: 'a', name: 'Steiger', uci_code: '1100a' }, { id: 'b', name: 'Eigene links' }, { id: 'c', name: 'Eigene rechts' }, { id: 'weg', name: 'Gelöscht', deleted_at: 'x' }];
const zur = (x) => uebungZumFeedback(L, x)?.id ?? null, mit = (...refs) => refs.map(exercise_ref => ({ exercise_ref }));
gleich('Kennung der Seite, sonst nichts', [zur({ id: 'b' }), zur({ id: 'fremd', code: '1100a' })], ['b', null]);
gleich('Kennung am Feedback vor Nummer', [zur({ eintraege: mit('alt'), code: '1100a' }), zur({ eintraege: mit('b', null, 'b') })], ['alt', 'b']);
gleich('Nummer: die aktive', [zur({ code: ' 1100A ' }), zur({ eintraege: mit('fremd'), code: '1100a' })], ['a', 'a']);
gleich('zwei verschiedene Übungen in einem Bündel: keine', zur({ eintraege: mit('b', 'c'), name: 'Eigene' }), null);
gleich('Name nur ganz', [zur({ name: 'eigene links' }), zur({ name: 'Eigene' }), zur({ name: 'Gelöscht' }), zur({})], ['b', null, null, null]);
console.log(ok + '/' + n + ' bestanden'); process.exit(ok === n ? 0 : 1);
