// node docs/entwurf-test.mjs — die Regeln der Entwürfe, ohne Browser.
const S = new Map();
globalThis.localStorage = new Proxy({
  getItem: k => S.has(k) ? S.get(k) : null, setItem: (k, v) => { S.set(k, String(v)); }, removeItem: k => { S.delete(k); },
}, { ownKeys: () => [...S.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
const E = await import('../src/lib/entwurf.js');
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const J = E.jetztSek(), H = 3600;
const u = (id, ziel, extra = {}) => ({ id, art: 'uebung', zielId: ziel, datum: '2026-12-23', versuche: ['success'], ...extra });

E.sichereEntwurf('U1', 'a1', u('1', 'A'));
t('kommt wieder', E.neuesterEntwurf('U1', 'a1')?.id === '1');
t('Konto groß/klein egal', E.neuesterEntwurf('u1', 'a1')?.id === '1');
t('anderer Sportler sieht nichts', !E.neuesterEntwurf('U1', 'a2'));
t('anderes Konto sieht nichts', !E.neuesterEntwurf('U2', 'a1'));
t('gezielt B: nichts von A', !E.entwurfFuer('U1', 'a1', 'uebung', 'B'));
E.sichereEntwurf('U1', 'a1', { ...u('2', 'B'), versuche: [] });
t('leeres B löscht A nicht', E.entwurfFuer('U1', 'a1', 'uebung', 'A')?.id === '1');
t('leer wird nicht abgelegt', !E.entwurfFuer('U1', 'a1', 'uebung', 'B'));
E.sichereEntwurf('U1', 'a1', { ...u('3', 'X'), art: 'block', versuche: [], zeitText: '43,5' }, J + 1);
t('jüngster ist der Block', E.neuesterEntwurf('U1', 'a1')?.id === '3');
t('je Art', E.neuesterEntwurf('U1', 'a1', 'uebung')?.id === '1');
E.sichereEntwurf('U1', 'a1', { ...u('1', 'A'), versuche: ['success', 'fail'] }, J + 2);
t('ersetzt statt verdoppelt', E.entwuerfe('U1', 'a1').length === 2 && E.entwurfFuer('U1', 'a1', 'uebung', 'A').versuche.length === 2);
E.sichereEntwurf('U1', 'a1', { ...u('1', 'A'), versuche: [] });
t('von Hand geleert = weg', !E.entwurfFuer('U1', 'a1', 'uebung', 'A'));
t('nur Notiz zählt', E.hatInhalt({ versuche: [], notiz: 'x' }));
t('nur Leerzeichen zählt nicht', !E.hatInhalt({ versuche: [], notiz: '  ', zeitText: ' ' }));
t('laufende Uhr zählt', E.hatInhalt({ startZeit: J }));
t('nur Seil gewählt zählt nicht', !E.hatInhalt({ versuche: [], mitSeil: true }));

S.clear(); E.sichereEntwurf('U1', 'a1', u('1', 'A'), J - 25 * H);
t('nach 25 h nicht mehr von selbst', !E.neuesterEntwurf('U1', 'a1'));
t('nach 25 h gezielt noch da', E.entwurfFuer('U1', 'a1', 'uebung', 'A')?.id === '1');
S.clear(); E.sichereEntwurf('U1', 'a1', u('1', 'A'), J - 23 * H);
t('nach 23 h geht er auf', E.neuesterEntwurf('U1', 'a1')?.id === '1');
S.clear(); E.sichereEntwurf('U1', 'a1', u('1', 'A'), J - 8 * 24 * H);
t('nach 8 Tagen weg', !E.entwurfFuer('U1', 'a1', 'uebung', 'A'));

S.clear(); E.sichereEntwurf('U1', 'a1', u('1', 'A'), J - 23 * H); E.sichereEntwurf('U1', 'a1', u('1', 'A'), J);
t('nur angesehen altert weiter', E.entwuerfe('U1', 'a1')[0].geaendert < J - 22 * H);
E.sichereEntwurf('U1', 'a1', u('1', 'NEU'), J);
t('gleiche Kennung nie doppelt', E.entwuerfe('U1', 'a1').length === 1);
S.clear(); E.sichereEntwurf('U1', 'a1', u('p', 'A'), J); E.sichereEntwurf('U1', 'a1', u('q', 'B'), J - 5); E.parkeEntwurf('U1', 'a1', 'p', J);
t('geparkt ist unsichtbar', E.neuesterEntwurf('U1', 'a1')?.id === 'q' && !E.entwurfFuer('U1', 'a1', 'uebung', 'A'));
E.sichereEntwurf('U1', 'a1', u('r', 'C'), J); E.raeumeGesicherte('U1', 'a1', [{ id: 'fremd' }]);
t('ohne Training kommt er nach 2 min wieder', E.entwuerfe('U1', 'a1', J + 130).some(e => e.id === 'p'));
E.raeumeGesicherte('U1', 'a1', [{ id: 'p' }, { id: 'q' }]);
t('mit Training ist er weg, andere bleiben', !E.entwuerfe('U1', 'a1', J + 130).some(e => e.id === 'p') && E.entwuerfe('U1', 'a1').length === 2);
S.clear(); for (let i = 0; i < 12; i++) E.sichereEntwurf('U1', 'a1', u('i' + i, 'Z' + i), J + i);
t('der neunte wirft keinen hinaus', E.entwuerfe('U1', 'a1', J + 20).length === 12);
for (let i = 12; i < 34; i++) E.sichereEntwurf('U1', 'a1', u('i' + i, 'Z' + i), J + i);
t('höchstens 30, die jüngsten', E.entwuerfe('U1', 'a1', J + 40).length === 30 && E.entwuerfe('U1', 'a1', J + 40)[0].id === 'i33');
E.loescheEntwurf('U1', 'a1', 'i33');
t('löschen trifft genau einen', E.entwuerfe('U1', 'a1', J + 40).length === 29);
{ const b = (mehr) => ({ art: 'block', modus: 'zeit', versuche: [], laufIds: ['x'], laufIdsOk: ['o1', 'o2'], ...mehr }), da = [{ id: 'x' }, { id: 'o1' }];
  t('Block schon gesichert: alle Läufe stehen da, je Reiter für sich', E.laeufeGesichert(b(), da) && !E.laeufeGesichert(b(), [])
    && !E.laeufeGesichert(b({ modus: 'geklappt', versuche: ['success', 'fail'] }), da) && E.laeufeGesichert(b({ modus: 'geklappt', versuche: ['success'], laufIdsOk: ['o1'] }), da));
  t('… ein Versuch dazu, oder noch nie gesichert: offen', !E.laeufeGesichert(b({ modus: 'geklappt', versuche: ['success', 'fail'], laufIdsOk: ['o1'] }), da) && !E.laeufeGesichert(b({ laufIds: [] }), da) && !E.laeufeGesichert(null, da)); }

// Langsames Netz: „Speichern“, zurück, derselbe Block noch einmal. Der vierte Versuch landete im Entwurf,
// der gerade hinausging, und war mit der Antwort weg.
{ S.clear(); const b = (id, versuche, laufIdsOk = []) => ({ id, art: 'block', zielId: 'X', datum: '2026-12-25', modus: 'geklappt', versuche, laufIdsOk });
  let gehoert = 0; const auf = E.beimSenden(() => { gehoert++; });
  E.sichereEntwurf('U1', 'a1', b('1', ['success', 'fail', 'success'], ['o1', 'o2', 'o3'])); E.sendet('1', true);
  t('Block unterwegs: gilt nicht als angefangen', !E.entwurfFuer('U1', 'a1', 'block', 'X') && !E.neuesterEntwurf('U1', 'a1') && gehoert === 1 && E.sendeStand() === 1);
  E.sichereEntwurf('U1', 'a1', b('2', ['success'])); E.loescheEntwurf('U1', 'a1', '1'); E.sendet('1', false);
  t('… die Antwort ist da: der neue bleibt stehen', E.entwuerfe('U1', 'a1').map(e => e.id).join() === '2');
  S.clear(); E.sichereEntwurf('U1', 'a1', b('1', ['success', 'fail', 'success'], ['o1', 'o2', 'o3'])); E.sendet('1', true);
  E.sichereEntwurf('U1', 'a1', b('2', ['success'])); E.sendet('1', false); E.sichereEntwurf('U1', 'a1', b('2', ['success', 'fail']));
  t('… nicht angekommen: beide liegen da, auch wenn im neuen weitergezählt wird', E.entwuerfe('U1', 'a1').map(e => e.id + e.versuche.length).sort().join() === '13,22');
  E.sichereEntwurf('U1', 'a1', b('3', ['fail'])); t('… sonst gilt weiter: je Block einer', E.entwuerfe('U1', 'a1').map(e => e.id).sort().join() === '1,3');
  auf(); E.sendet('1', true); E.sendet('1', false); t('… abgemeldet hört niemand mehr mit', gehoert === 4); }

S.clear(); E.sichereEntwurf('U1', 'q', u('q', 'A')); E.sichereEntwurf('U1', 'q', u('q2', 'C')); E.sichereEntwurf('U1', 'z', u('z', 'A'));
E.verschiebeEntwuerfe('U1', 'q', 'z');
t('Zusammenführen: Ziel gewinnt, Rest kommt mit', E.entwurfFuer('U1', 'z', 'uebung', 'A').id === 'z' && E.entwurfFuer('U1', 'z', 'uebung', 'C').id === 'q2' && !E.entwuerfe('U1', 'q').length);
E.sichereEntwurf('U2', 'z', u('f', 'A')); E.loescheKontoEntwuerfe('U1');
t('Konto löschen lässt andere stehen', !E.entwuerfe('U1', 'z').length && E.entwuerfe('U2', 'z').length === 1);

// Feedback
S.clear(); const f = (text, mehr) => ({ athlet: 'a1', fehlerbild: text, ...mehr });
E.sichereFeedbackEntwurf('U1', 'a1', 'neu', f('Knie'), J); E.sichereFeedbackEntwurf('U1', 'a1', 'f:9', { handlung: 'x' }, J);
t('Feedback: übersteht das Neuladen, je Ziel', E.feedbackEntwurf('U1', 'a1', 'neu').stand.fehlerbild === 'Knie' && E.feedbackEntwurf('U1', 'a1', 'f:9').stand.handlung === 'x');
t('Feedback: nicht beim anderen Sportler, nicht im anderen Konto', !E.feedbackEntwurf('U1', 'a2', 'neu') && !E.feedbackEntwurf('U2', 'a1', 'neu') && !E.feedbackEntwurf('U1', 'a1', 'f:8'));
E.sichereFeedbackEntwurf('U1', 'a1', 'neu', null, J);
t('Feedback: gesichert ist weg, der andere bleibt', !E.feedbackEntwurf('U1', 'a1', 'neu') && !!E.feedbackEntwurf('U1', 'a1', 'f:9'));
E.sichereFeedbackEntwurf('U1', 'a1', 'u:A', f('Arme'), J - 25 * H);
t('Feedback: aus der Übung nach 25 h nur dort', !E.feedbackEntwurf('U1', 'a1', 'neu') && E.feedbackEntwurf('U1', 'a1', 'u:A').stand.fehlerbild === 'Arme' && !E.feedbackEntwurf('U1', 'a1', 'u:B'));
E.sichereFeedbackEntwurf('U1', 'a1', 'u:B', f('Beine'), J - H);
t('Feedback: frisch auch ohne Vorgabe', E.feedbackEntwurf('U1', 'a1', 'neu').ziel === 'u:B');
E.sichereFeedbackEntwurf('U1', 'a1', 'u:B', f('Beine'), J);
t('Feedback: nur angesehen altert weiter', E.feedbackEntwurf('U1', 'a1', 'u:B').geaendert < J);
t('Feedback: nach 8 Tagen weg', !E.feedbackEntwurf('U1', 'a1', 'u:B', J + 8 * 24 * H));
t('Feedback: stört die Entwürfe der Trainings nicht', !E.entwuerfe('U1', 'a1').length);
E.verschiebeEntwuerfe('U1', 'a1', 'a3');
t('Feedback: zieht beim Zusammenführen mit', E.feedbackEntwurf('U1', 'a3', 'u:B').stand.athlet === 'a3' && !E.feedbackEntwurf('U1', 'a1', 'u:B'));
E.haengeEntwuerfeUm('U1', 'Beine', 'Fuss'); t('Feedback: ersetzte Kennung gilt auch hier', E.feedbackEntwurf('U1', 'a3', 'u:B').stand.fehlerbild === 'Fuss');
E.loescheKontoEntwuerfe('U1'); t('Feedback: Konto gelöscht, Entwurf auch', !E.feedbackEntwurf('U1', 'a3', 'u:B'));

S.clear(); const alt = { exerciseId: 'A', athleteId: 'a1', entries: ['success', 'fail'], notes: 'n', withRope: true, repCounts: [2, 0], date: '2026-12-22' };
S.set('artcyc:erfassenDraft', JSON.stringify(alt)); E.uebernimmAlten('U1', ['a1']);
const uebernommen = E.entwurfFuer('U1', 'a1', 'uebung', 'A');
t('alter Platz wird übernommen', uebernommen?.versuche.length === 2 && uebernommen.stufen[0] === 2 && uebernommen.datum === '2026-12-22' && !S.has('artcyc:erfassenDraft'));
S.clear(); S.set('artcyc:erfassenDraft', JSON.stringify(alt)); E.uebernimmAlten('U9', ['x']);
t('fremder alter Platz wird nur gelöscht', S.size === 0);
S.clear(); S.set('artcyc:erfassenDraft', '{kaputt'); E.uebernimmAlten('U1', ['a1']);
t('unlesbarer alter Platz schadet nicht', S.size === 0);
S.set('artcyc:entwurf:v1:u1:a1', '{kaputt'); t('unlesbare Liste = leer', E.entwuerfe('U1', 'a1').length === 0);

t('Uhr nach 1 min läuft weiter', E.uhrAusEntwurf({ startZeit: J - 60 }, J).laeuft);
t('Uhr nach 11 min vergessen', E.uhrAusEntwurf({ startZeit: J - 660 }, J).vergessen);
t('Uhr aus der Zukunft vergessen', E.uhrAusEntwurf({ startZeit: J + 60 }, J).vergessen);
t('ohne Uhr', !E.uhrAusEntwurf({}, J).vergessen);
const lange = { startZeit: J - 660, verstrichen: 0, versuche: [], notiz: ' ' };
t('nur vergessene Uhr: nichts zu retten', E.nurVergesseneUhr(lange, J));
t('Uhr läuft noch: bleibt', !E.nurVergesseneUhr({ ...lange, startZeit: J - 60 }, J));
t('vorher Gestopptes bleibt', !E.nurVergesseneUhr({ ...lange, verstrichen: 41.8 }, J));
t('Versuche bleiben', !E.nurVergesseneUhr({ ...lange, versuche: ['success'] }, J));
t('Notiz bleibt', !E.nurVergesseneUhr({ ...lange, notiz: 'x' }, J));
t('ohne Uhr nichts wegwerfen', !E.nurVergesseneUhr({ verstrichen: 0 }, J));
globalThis.localStorage = { getItem() { throw new Error('zu'); }, setItem() { throw new Error('zu'); }, removeItem() { throw new Error('zu'); } };
t('gesperrter Speicher wirft nicht', E.sichereEntwurf('U1', 'a1', u('1', 'A')) === false && !E.neuesterEntwurf('U1', 'a1')
  && E.sichereFeedbackEntwurf('U1', 'a1', 'neu', { fehlerbild: 'x' }) === false && !E.feedbackEntwurf('U1', 'a1', 'neu'));
console.log(ok + '/' + n + ' bestanden'); process.exit(ok === n ? 0 : 1);
