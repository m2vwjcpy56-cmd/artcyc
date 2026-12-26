// node docs/bogenentwurf-test.mjs — Entwürfe von Wertungsbögen, ohne Browser.
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const fach = new Map();
globalThis.localStorage = new Proxy({}, {
  get: (_, k) => ({ getItem: x => fach.get(x) ?? null, setItem: (x, v) => { fach.set(x, String(v)); }, removeItem: x => { fach.delete(x); } })[k],
  ownKeys: () => [...fach.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) });
const { bogenEntwurf, bogenSchluessel, kanon, verschiebeBoegen } = await import('../src/lib/bogenentwurf.js');
const leg = (k, v) => fach.set(k, JSON.stringify(v));
const zeile = (m) => ({ exerciseId: 'u', included: true, cross: 0, wave: 0, bar: 0, circle: 0, schwPct: 0, taktischePunkte: 0, ...m });
const bogen = { id: 'w1', athlete_id: 'A', name: 'DM', date: '2026-10-01', location: '', table1: [{ cross: 2 }, {}], table2: [], pdf_ref: null };
const ruf = (m) => bogenEntwurf({ uid: 'ich', ath: 'A', art: 'wettkampf', ...m });

t('gleicher Inhalt, andere Reihenfolge und leere Felder', kanon({ a: 1, b: { c: 2, d: null } }) === kanon({ b: { c: 2 }, a: 1 }) && kanon({ a: 1 }) !== kanon({ a: 2 }));
t('kein Entwurf', !ruf({ bogen }).entwurf && !ruf({}).fragen);
const key = bogenSchluessel('ich', 'A', 'wettkampf', 'w1');
leg(key, { name: 'DM', _ausgang: kanon(bogen), table1: [zeile({ cross: 3 })] });
t('Neuladen beim Bearbeiten: geht ohne Frage weiter', ruf({ bogen }).entwurf.table1[0].cross === 3 && !ruf({ bogen }).fragen);
const korrigiert = { ...bogen, table1: [{ cross: 1 }, {}] };
t('am iPhone korrigiert: erst fragen', ruf({ bogen: korrigiert }).fragen && ruf({ bogen: korrigiert }).entwurf);
leg(key, { name: 'DM', date: '2026-10-01', _ausgang: 'alt', table1: [zeile({ cross: 1 }), zeile()] });
t('Entwurf sagt dasselbe wie der gesicherte Bogen: weg damit', !ruf({ bogen: korrigiert }).entwurf && !fach.has(key));
const A1 = [{ code: '1a', points: 1 }, { code: '2a', points: 2 }], A2 = [...A1].reverse();
const mitUebungen = { ...korrigiert, pdf_ref: { program_snapshot: A1 } };
leg(key, { name: 'DM', date: '2026-10-01', _ausgang: 'alt', uebungen: A2, table1: [zeile({ cross: 1 }), zeile()] });
t('gleiche Abzüge an anderen Übungen: nicht dasselbe, fragen', ruf({ bogen: mitUebungen }).fragen);
leg(key, { name: 'DM', date: '2026-10-01', _ausgang: 'alt', uebungen: A1, table1: [zeile({ cross: 1 }), zeile()] });
t('gleiche Abzüge an denselben Übungen: weg damit', !ruf({ bogen: mitUebungen }).entwurf && !fach.has(key));

leg('artcyc:wk-draft:v2:w1', { name: 'DM', date: '2026-10-01', table1: [zeile({ cross: 2 }), zeile()], table2: [] });
t('alte Fassung, nur geöffnet: keine Frage', !ruf({ bogen }).fragen && !fach.has('artcyc:wk-draft:v2:w1'));
leg('artcyc:wk-draft:v2:w1', { name: 'DM', date: '2026-10-01', table1: [zeile({ cross: 5 })] });
t('alte Fassung mit Eingaben: fragen', ruf({ bogen }).fragen && ruf({ bogen }).alt === 'artcyc:wk-draft:v2:w1');

// Dessen Zeilen folgen dem Programm, das eine Übung verloren hat.
const dreier = [...A1, { code: '3a', points: 3 }], heute = [dreier[0], dreier[2]];
const gekuerzt = { ...bogen, program_id: 'p', table1: [{ cross: 1 }, { cross: 2 }, { cross: 3 }], pdf_ref: { program_snapshot: dreier } };
const v2 = (cross, mehr) => leg('artcyc:wk-draft:v2:w1', { name: 'DM', date: '2026-10-01', programId: 'p', table1: cross.map(x => zeile({ cross: x })), table2: [zeile(), zeile()], ...mehr });
v2([1, 2]); t('alte Fassung, nur geöffnet, Programm geändert: keine Frage', !ruf({ bogen: gekuerzt, heute }).entwurf && !fach.has('artcyc:wk-draft:v2:w1'));
v2([1, 5]); let alt = ruf({ bogen: gekuerzt, heute });
t('… mit Eingabe: die Zeilen passen wieder zum Bogen', alt.fragen && alt.entwurf.uebungen === dreier && alt.entwurf.table1.map(x => x.cross).join() === '1,5,3');
v2([1, 5], { programId: 'q' }); alt = ruf({ bogen: gekuerzt, heute });
t('… anderes Programm gewählt: bleibt, wie er ist', alt.fragen && !alt.entwurf.uebungen && alt.entwurf.table1.length === 2);
fach.delete('artcyc:wk-draft:v2:w1');

leg('artcyc:wk-draft:new', { name: 'Halber Wettkampf', athleteId: 'A', table1: [] });
t('alter „new“-Entwurf: nur beim Wettkampf, nicht beim Durchlauf', ruf({}).fragen && !ruf({ art: 'training' }).entwurf);
t('… und nur beim selben Sportler', !ruf({ ath: 'B' }).entwurf && fach.has('artcyc:wk-draft:new'));
leg('artcyc:wk-draft:new', { name: '', athleteId: 'A', programId: 'p', table1: [zeile()] });
t('alter Entwurf ohne Eingabe: weg', !ruf({}).entwurf && !fach.has('artcyc:wk-draft:new'));

leg(bogenSchluessel('ich', 'A', 'training'), { table1: [zeile({ wave: 1 })] });
t('je Konto, Sportler und Art getrennt', ruf({ art: 'training' }).entwurf && !ruf({}).entwurf && !ruf({ art: 'training', ath: 'B' }).entwurf && !ruf({ art: 'training', uid: 'du' }).entwurf);
leg('artcyc:plantap:A:2026-12-23', { x: ['success'] });
verschiebeBoegen('A', 'B');
t('Zusammenführen: zieht mit um', ruf({ art: 'training', ath: 'B' }).entwurf && !ruf({ art: 'training' }).entwurf && fach.has('artcyc:plantap:B:2026-12-23') && !fach.has('artcyc:plantap:A:2026-12-23'));
// Ein neuer Bogen: am selben Tag von selbst, dann mit Frage, nach sieben Tagen weg
const neu = bogenSchluessel('ich', 'A', 'wettkampf'), vorStunden = (h) => { leg(neu, { name: 'Pokal', _ausgang: null, _zeit: Date.now() - h * 3600e3, table1: [zeile({ cross: 1 })] }); const r = ruf({}); return [!!r.entwurf, r.fragen, fach.has(neu)].join(); };
t('Frist wie am iPhone', [1, 25, 24 * 8].map(vorStunden).join(' ') === 'true,false,true true,true,true false,false,false');
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
