// node docs/feedbackeintrag-test.mjs — Feedback ändern sendet nur, was angefasst wurde. Ohne Browser.
import { GESPEICHERT, formularAus, geaendertesFeedback, neuesFeedback, uebungFuer } from '../src/lib/feedbackeintrag.js';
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
console.log(ok + '/' + n + ' bestanden'); process.exit(ok === n ? 0 : 1);
