// node docs/plaene-test.mjs — Trainingspläne: Web und iPhone teilen einen Snapshot.
import { abgleichen, abzugSenken, aenderungen, anwenden, dritteImPlan, einarbeiten, erledigt, fremderLauf, istLeer, istMarkeVon, laufAufheben, laufenderDurchgang, laufZiehtAb, markeFuer, merkeAbzug, modusVon, nurEineUebung, planAbgleich, planKacheln, planSichern, protokollTage, pufferMitSeil, uebungenIm, umhaengen, vormerken } from '../src/lib/plaene.js';
import { fremdesKonto, gehoertZu, mitNummer, planUebung, uebungenFuer } from '../src/lib/uebungen.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const j = JSON.stringify, kopie = x => (x === undefined ? undefined : JSON.parse(j(x)));

const A = { id: 'a', name: 'A', runs: [] }, B = { id: 'b', name: 'B', neuesFeld: { x: 1 } }, C = { id: 'c', name: 'C' };
t('ersetzen, streichen, anhängen; Reihenfolge und Fremdes bleiben', j(einarbeiten([A, B, C], { a: { ...A, name: 'A2' }, c: null, d: { id: 'd' } })) === j([{ ...A, name: 'A2' }, B, { id: 'd' }]));
t('Löschen von etwas, das es nicht gibt', j(einarbeiten([A], { weg: null })) === j([A]) && einarbeiten(null, {}).length === 0);
t('Änderungen finden', j(aenderungen([A, B], [{ ...A, name: 'x' }, C])) === j({ a: { ...A, name: 'x' }, c: C, b: null }) && j(aenderungen([A, B], [A, B])) === '{}');
t('hin und zurück', j(einarbeiten([A, B], aenderungen([A, B], [B, C]))) === j([B, C]));
t('leer', istLeer(null) && istLeer({ plaene: {}, felder: {} }) && !istLeer({ plaene: { a: null } }) && !istLeer({ anlegen: true }));

// Ein nachgebauter Server: eine Zeile je Konto, wie user_data_snapshots.
let server, offen, netz;
const wege = (mehr) => ({
  lies: () => kopie(offen), schreib: o => { offen = o; },
  hole: async () => (netz === 'weg' ? { data: null, error: { message: 'Failed to fetch' } } : { data: server ? { data: kopie(server) } : null, error: null }),
  aendere: async s => { server = kopie(s); return { error: null }; },
  lege: async s => { if (server) return { error: { code: '23505' } }; server = kopie(s); return { error: null }; },
  grund: () => ({ migrated_to_tables: true, trainingPlans: [] }), ...mehr });

// Der gemeldete Fall: Tab von heute Morgen, iPhone am Nachmittag, Web am Abend.
server = { uci_custom: null, vomIphone: 7, trainingPlans: [{ ...A, runs: [{ id: 'r1' }] }, B, C] }; netz = 'da';
offen = vormerken(null, { plaene: { d: { id: 'd', name: 'neu im Web' } } });
let r = await abgleichen(wege());
t('Pläne vom iPhone bleiben, der neue kommt dazu', j(server.trainingPlans.map(p => p.id)) === j(['a', 'b', 'c', 'd']) && server.trainingPlans[0].runs.length === 1);
t('andere Felder und unbekannte Plan-Felder bleiben', server.vomIphone === 7 && server.trainingPlans[1].neuesFeld.x === 1);
t('danach nichts mehr vorgemerkt, neuer Stand zurück', istLeer(offen) && j(r.stand) === j(server));

const davor = j(server); netz = 'weg';
offen = vormerken(null, { plaene: { a: null } });
r = await abgleichen(wege());
t('Lesen scheitert: nicht schreiben, vorgemerkt lassen', r.error && j(server) === davor && !istLeer(offen));
netz = 'da'; await abgleichen(wege());
t('später nachgeholt', j(server.trainingPlans.map(p => p.id)) === j(['b', 'c', 'd']) && istLeer(offen));

offen = vormerken(null, { plaene: { b: { ...B, name: 'B1' } } });
r = await abgleichen(wege({ aendere: async () => ({ error: { message: 'Failed to fetch' } }) }));
t('Schreiben scheitert: bleibt vorgemerkt', r.error && offen.plaene.b.name === 'B1');
await abgleichen(wege({ aendere: async s => { server = kopie(s); offen = vormerken(offen, { plaene: { b: { ...B, name: 'B2' } } }); return { error: null }; } }));
t('während des Sendens weitergetippt: der neue Stand bleibt vorgemerkt', offen.plaene.b.name === 'B2' && server.trainingPlans[0].name === 'B1');
await abgleichen(wege());
t('… und geht danach raus', server.trainingPlans[0].name === 'B2' && istLeer(offen));

server = null; offen = vormerken(null, { plaene: { a: A } });
await abgleichen(wege());
t('keine Zeile: anlegen', server.migrated_to_tables && server.trainingPlans[0].id === 'a');
server = { trainingPlans: [B] }; offen = vormerken(null, { plaene: { a: A } });
r = await abgleichen(wege({ hole: async () => ({ data: null, error: null }) }));
t('Zeile doch da: sie wird nie ersetzt', r.error.code === '23505' && j(server.trainingPlans) === j([B]) && !istLeer(offen));

// Einrichten eines Kontos, das am Server schon eingerichtet ist (Laden war gescheitert).
server = { trainingPlans: [B], disziplin: '2er' }; offen = { anlegen: true };
r = await abgleichen(wege({ grund: () => ({ disziplin: '1er' }) }));
t('Einrichten überschreibt kein vorhandenes Konto', server.disziplin === '2er' && r.stand.disziplin === '2er' && istLeer(offen));
server = null; offen = { anlegen: true };
await abgleichen(wege({ grund: () => ({ disziplin: '1er' }) }));
t('… legt aber ein neues an', server.disziplin === '1er' && istLeer(offen));
server = null; offen = null; r = await abgleichen(wege());
t('nichts vorgemerkt, keine Zeile: es entsteht auch keine', r.stand === null && server === null);

// ── Derselbe Plan auf beiden Seiten (Fälle wie in der Selbstprüfung am iPhone, 16 ff.)
const P = (mehr) => ({ id: 'p', name: 'Plan', items: [{ id: 'i1', label: 'A', doneCounts: { mo: 2 } }], logged: { 'mo|x|0': {} }, runs: [{ id: 'r1' }], ...mehr });
const dienstag = P({ name: 'Umbenannt', neuesFeld: 1, items: [{ id: 'i1', label: 'A', doneCounts: { mo: 5, di: 3 } }, { id: 'i2', label: 'B' }],
  logged: { 'mo|x|0': {}, 'di|x|0': { repCount: 4 } }, runs: [{ id: 'r1' }, { id: 'r2' }] });
const mitDone = (p, dc) => ({ ...p, items: p.items.map(i => (i.id === 'i1' ? { ...i, doneCounts: { ...i.doneCounts, ...dc } } : i)) });
// Wie die App: was angezeigt wird, was vorgemerkt ist, was am Server steht.
let zeigt;
const tippe = fn => { const neu = kopie(fn(zeigt)); offen = kopie(vormerken(offen, { plaene: { [neu.id]: neu }, vorher: [zeigt] })); zeigt = neu; };
const sende = async (mehr) => { const zeige = s => { zeigt = kopie(anwenden(s, offen)).trainingPlans.find(p => p.id === 'p'); };
  const e = await abgleichen(wege({ schreib: o => { offen = kopie(o); }, zeige, ...mehr })); if (e.stand) zeige(e.stand); return e; };
const anfang = (hier, dort) => { zeigt = kopie(hier); offen = null; server = { trainingPlans: [kopie(dort)] }; netz = 'da'; };
const dort = () => server.trainingPlans.find(p => p.id === 'p');
const kommtAn = { aendere: async s => { server = kopie(s); return { error: { message: 'Failed to fetch' } }; } };   // … aber die Antwort nicht
const scheitert = { aendere: async () => ({ error: { message: 'Failed to fetch' } }) };

anfang(P(), dienstag); tippe(p => mitDone(p, { mi: 1 })); await sende();
t('ein Haken auf altem Stand nimmt nichts zurück', j(dort()) === j(mitDone(dienstag, { mi: 1 })));
t('die Anzeige zeigt den gemeinsamen Stand, nichts wartet', j(zeigt) === j(dort()) && istLeer(offen));

anfang(P(), dienstag); tippe(p => ({ ...p, logged: {}, runs: undefined })); tippe(p => mitDone(p, { mi: 1 }));
netz = 'weg'; await sende(); netz = 'da'; offen = kopie(offen); zeigt = null; await sende();
t('ohne Netz und neu geladen: hier Zurückgenommenes bleibt weg, der Rest bleibt', j(Object.keys(dort().logged)) === j(['di|x|0']) && j(dort().runs) === j([{ id: 'r2' }])
  && j(dort().items[0].doneCounts) === j({ mo: 5, di: 3, mi: 1 }) && dort().items.length === 2);

anfang(dienstag, { ...P({ items: [{ id: 'i2', label: 'B' }], runs: undefined }), logged: {} }); tippe(p => ({ ...p, runs: [...p.runs, { id: 'r3' }] })); await sende();
t('dort Gelöschtes kommt nicht wieder', j([dort().items.map(i => i.id), dort().logged, dort().runs.map(r => r.id)]) === j([['i2'], {}, ['r3']]));
anfang(P(), P({ items: [{ id: 'i2' }, { id: 'i1', label: 'A', doneCounts: { mo: 2 } }] })); tippe(p => mitDone(p, { mi: 1 })); await sende();
t('Reihenfolge vom Server', j(dort().items.map(i => i.id)) === j(['i2', 'i1']));
anfang(P(), mitDone(P(), { mo: 9 })); tippe(p => mitDone(p, { mo: 3 })); await sende();
t('beide am selben Wert: der hiesige gilt', dort().items[0].doneCounts.mo === 3);
anfang(P(), mitDone(P(), { mo: 9 })); tippe(p => mitDone(p, { mo: 3 })); tippe(p => mitDone(p, { mo: 2 })); await sende();
t('getippt und gleich zurückgenommen: der andere Wert bleibt', dort().items[0].doneCounts.mo === 9);

for (const geladen of [false, true]) {
  anfang(P(), dienstag); tippe(p => mitDone(p, { mi: 2, do: 1 })); await sende(kommtAn);
  t('Antwort verloren: der Plan wartet, die Anzeige ist schon gemeinsam', dort().items[0].doneCounts.mi === 2 && !istLeer(offen) && zeigt.runs.length === 2);
  if (geladen) {   // die Datenbank gibt Schlüssel in anderer Reihenfolge zurück
    offen = kopie(offen); server.trainingPlans[0] = Object.fromEntries(Object.entries(dort()).reverse());
  }
  tippe(p => ({ ...mitDone(p, { mi: 1, do: undefined }), runs: p.runs.filter(r => r.id !== 'r2') })); await sende();
  t('… die Rücknahme danach gilt' + (geladen ? ' (neu geladen)' : ''), j(dort().items[0].doneCounts) === j({ mo: 5, di: 3, mi: 1 }) && dort().runs.length === 1 && istLeer(offen));
}
anfang(P(), dienstag); tippe(p => mitDone(p, { mi: 1 })); await sende(scheitert);
server.trainingPlans[0] = mitDone({ ...dienstag, runs: [...dienstag.runs, { id: 'r9' }] }, { do: 7 }); await sende();
t('zweimal angesetzt, dazwischen ging es dort weiter', j(dort().items[0].doneCounts) === j({ mo: 5, di: 3, do: 7, mi: 1 }) && dort().runs.length === 3);
anfang(P(), dienstag); tippe(p => mitDone(p, { mi: 1, so: 1 }));
await sende({ aendere: async s => { server = kopie(s); tippe(p => ({ ...mitDone(p, { mi: 2, so: undefined }), runs: p.runs.filter(r => r.id !== 'r2') })); return { error: null }; } });
t('beim Senden weitergetippt: wartet, der gemeinsame Stand bleibt stehen', offen.plaene.p.items[0].doneCounts.mi === 2 && zeigt.items.length === 2 && zeigt.runs.length === 1);
server.trainingPlans[0] = mitDone(dort(), { do: 1 }); await sende();
t('… und setzt auf dem Gesendeten auf', j(dort().items[0].doneCounts) === j({ mo: 5, di: 3, mi: 2, do: 1 }) && dort().runs.length === 1 && istLeer(offen));

// ── Zwei Geräte zugleich: Der Server nimmt nur an, was auf seinem jetzigen Stand aufsetzt.
{
  // Eine Zeile mit Zeitstempel. `dazwischen` läuft zwischen dem Lesen und dem Schreiben.
  let zeit, uhr = 0, dazwischen = null, runden = 0;
  const schreibt = (daten) => { server = kopie(daten); zeit = 'T' + (++uhr); };
  const zug = () => { runden++; const f = dazwischen; dazwischen = null; f?.(); };
  const echt = {
    hole: async () => { const zeile = server ? { data: kopie(server), updated_at: zeit } : null; zug(); return { data: zeile, error: null }; },
    aendere: async (s, seit) => { if (!server || seit !== zeit) return { error: null, belegt: true }; schreibt(s); return { error: null }; },
    lege: async s => { if (server) return { error: { code: '23505' } }; schreibt(s); return { error: null }; } };
  const zweites = (tag) => schreibt({ ...server, vomIphone: tag, trainingPlans: server.trainingPlans.map(p => ({ ...p, logged: { ...p.logged, [tag + '|x|0']: {} } })) });
  for (const leer of [false, true]) {
    anfang(P(), P()); zeit = leer ? null : 'T0'; dazwischen = () => zweites('di');
    tippe(p => ({ ...p, logged: { ...p.logged, 'mi|x|0': {} } })); offen = kopie(vormerken(offen, { felder: { hier: 1 } }));
    const e = await sende(echt);
    t('zwei Geräte am selben Plan: beide Marken stehen da' + (leer ? ' (Zeile ohne Zeitstempel)' : ''), !e.error && j(Object.keys(dort().logged)) === j(['mo|x|0', 'di|x|0', 'mi|x|0']));
    t('… auch die Felder daneben, und nichts wartet mehr', server.vomIphone === 'di' && server.hier === 1 && istLeer(offen) && j(zeigt) === j(dort()));
  }
  anfang(P(), P()); zeit = 'T0'; runden = 0;
  const immer = () => { dazwischen = () => { zweites('w' + runden); immer(); }; };
  immer(); tippe(p => ({ ...p, logged: { ...p.logged, 'mi|x|0': {} } }));
  const e = await sende(echt);
  t('Dauerkonflikt: nach fünf Runden Schluss, die Änderung wartet weiter', e.error && runden === 5 && !istLeer(offen) && !('mi|x|0' in dort().logged) && 'mi|x|0' in offen.plaene.p.logged);
  dazwischen = null; await sende(echt);
  t('… und kommt beim nächsten Mal dazu, ohne das andere zu verdrängen', Object.keys(dort().logged).length === 7 && 'mi|x|0' in dort().logged && istLeer(offen));
  server = null; offen = vormerken(null, { plaene: { a: A } }); dazwischen = () => schreibt({ trainingPlans: [B] });
  await abgleichen(wege(echt));
  t('Zeile entsteht genau dazwischen: beide Pläne stehen da', j(server.trainingPlans.map(p => p.id)) === j(['b', 'a']) && istLeer(offen));
}

server = { trainingPlans: [] }; offen = null; zeigt = { id: 'p', name: 'Neu', items: [] };
offen = vormerken(null, { plaene: { p: zeigt }, vorher: [] }); await sende(kommtAn);
server.trainingPlans[0] = { ...dort(), runs: [{ id: 'vomIphone' }] }; await sende();
t('neu angelegt, Antwort verloren: ein Durchgang vom iPhone bleibt', dort().runs.length === 1 && istLeer(offen));
anfang(P(), dienstag); offen = { plaene: { p: P({ name: 'alt vorgemerkt' }) }, felder: {} }; await sende();
t('ältere Vormerkung ohne Grundlage: ersetzt wie bisher', j(dort()) === j(P({ name: 'alt vorgemerkt' })));
anfang(P(), dienstag); offen = vormerken(vormerken(null, { plaene: { p: null }, vorher: [P()] }), { plaene: { p: P() }, vorher: [] }); await sende();
t('gelöscht und wieder eingespielt: genau dieser Stand', j(dort()) === j(P()));
// Zwei offene Fenster teilen sich die Vormerkung, nicht die Anzeige.
anfang(P(), P()); netz = 'weg'; tippe(p => mitDone(p, { mi: 1 })); zeigt = P(); tippe(p => ({ ...p, name: 'Fenster 2' })); netz = 'da'; await sende();
t('zweites Fenster überschreibt die Vormerkung des ersten nicht', dort().name === 'Fenster 2' && dort().items[0].doneCounts.mi === 1);
t('Werte ohne Kennung gelten als Ganzes', j(planAbgleich({ idx: [0, 1, 2] }, { idx: [0, 5] }, { idx: [0, 1] })) === j({ idx: [0, 1, 2] })
  && j(planAbgleich({ idx: [0, 1], n: 2 }, { idx: [0, 5] }, { idx: [0, 1] })) === j({ idx: [0, 5], n: 2 }));
const start = P(), jetzt = P({ items: [...P().items, { id: 'neu' }], runs: [{ id: 'r1' }, { id: 'r2' }] });
t('offenes Formular behält Nachgeladenes', j(planAbgleich({ ...start, name: 'N' }, jetzt, start)) === j({ ...jetzt, name: 'N' }));

t('Felder: nur geänderte', j(anwenden({ x: 1, y: 2, trainingPlans: [A] }, { felder: { y: 3 } })) === j({ x: 1, y: 3, trainingPlans: [A] }));
t('erledigt: Gelöschtes zählt', istLeer(erledigt({ plaene: { a: null } }, { plaene: { a: null } })));

// Markierungen: eigene in der Schreibweise des iPhones, betreute mit Kennung dahinter.
const eigene = markeFuer('2026-12-23', 'ex1|0', null), lenas = markeFuer('2026-12-23', 'ex1|0', 'lena');
t('Schlüssel', eigene === '2026-12-23|ex1|0' && lenas === '2026-12-23|ex1|0|lena');
const alle = [eigene, lenas, markeFuer('2026-12-23', 'ex1|1', 'tom'), markeFuer('2026-12-22', 'ex1|0', null), markeFuer('2026-12-22', 'ex1|0', 'lena')];
t('Tag löschen beim eigenen Sportler trifft nur die eigenen', j(alle.filter(k => istMarkeVon(k, '2026-12-23', null))) === j([eigene]));
t('… und bei Lena nur ihre', j(alle.filter(k => istMarkeVon(k, '2026-12-23', 'lena'))) === j([lenas]));

// Zusammengeführt oder verschoben: die Marken gehen mit den Trainings mit.
const sortiert = o => Object.entries(o).sort();
const gemischt = { id: 'p', name: 'P', logged: { [eigene]: { repCount: 4 }, [lenas]: { repCount: 2 }, 'd|ex1|0|tom': {} },
  items: [{ id: 'i1', doneCounts: { d: 5, 'd|lena': 2, 'e|lena': 1 } }, { id: 'i2' }],
  runs: [{ id: 'r0', athleteId: 'ich' }], runsBetreut: [{ id: 'r1', athleteId: 'lena' }, { id: 'r2', athleteId: 'tom' }] };
const zuAnna = umhaengen(gemischt, 'lena', 'anna', false);
t('umgehängt: Marke, Haken und Durchgang tragen die neue Kennung', j(sortiert(zuAnna.logged)) === j(sortiert({ [eigene]: { repCount: 4 }, [lenas.replace('lena', 'anna')]: { repCount: 2 }, 'd|ex1|0|tom': {} }))
  && j(sortiert(zuAnna.items[0].doneCounts)) === j(sortiert({ d: 5, 'd|anna': 2, 'e|anna': 1 })) && j(zuAnna.runsBetreut.map(r => r.athleteId)) === j(['tom', 'anna']) && zuAnna.runs.length === 1);
const zuMir = umhaengen(gemischt, 'lena', 'ich', true);
t('… zum eigenen Sportler: ohne Kennung, der eigene Stand gilt', j(sortiert(zuMir.logged)) === j(sortiert({ [eigene]: { repCount: 4 }, 'd|ex1|0|tom': {} }))
  && j(sortiert(zuMir.items[0].doneCounts)) === j(sortiert({ d: 5, e: 1 })) && j(zuMir.runs.map(r => r.id)) === j(['r0', 'r1']) && j(zuMir.runsBetreut.map(r => r.id)) === j(['r2']));
t('… wer nicht vorkommt, ändert nichts', j(aenderungen([gemischt, A], [gemischt, A].map(p => umhaengen(p, 'niemand', 'anna', false)))) === '{}');
// ── Welche Übung gehört zu welchem Sportler? (auch im Selbsttest am iPhone)
// Das Konto „tr“ trainiert: tessa ist sein eigenes Profil, nele hat kein Konto, paul eins, das Team auch keins.
const konten = { tessa: 'tr', paul: 'pa' };
const fuer = (id, ich = 'tr') => ({ id, konto: konten[id] || null, ich });
const ue = (id, owner_id, athlete_id, uci_code, mehr) => ({ id, owner_id, athlete_id, uci_code, name: 'N ' + uci_code, active: true, ...mehr });
const ids = l => l.map(e => e.id);
{
  const liste = [ue('t1', 'tr', null, '1186a'), ue('p1', 'pa', null, ' 1186A '), ue('n1', 'tr', 'nele', '1186a'), ue('f1', 'fr', null, '1186a'),
    ue('t2', 'tr', 'tessa', '1103a'), ue('p2', 'pa', 'paul', '1186a', { active: false }), ue('neu', undefined, 'nele', '1121a')];
  t('Sportler mit Konto: genau eine 1186a, die seines Kontos', j(ids(uebungenFuer(liste, fuer('paul')).filter(e => e.active))) === j(['p1']));
  t('… auch wenn er selbst angemeldet ist', mitNummer(liste, '1186a', fuer('paul', 'pa')).id === 'p1');
  t('ohne Konto: seine schlägt die meines Kontos, fremde nie', j(ids(uebungenFuer(liste, fuer('nele')))) === j(['n1', 'neu']) && mitNummer(liste, '1186A', fuer('nele')).id === 'n1');
  t('Team und eigenes Profil wie bisher', j(ids(uebungenFuer(liste, fuer('team')))) === j(['t1']) && j(ids(uebungenFuer(liste, fuer('tessa')))) === j(['t2', 't1']));
  t('niemand gewählt: nur die des Kontos', j(ids(uebungenFuer(liste, fuer(null)))) === j(['t1']));
  t('noch nicht gesendet: gehört dem angemeldeten Konto', gehoertZu({ id: 'x' }, fuer('tessa')) && !gehoertZu({ id: 'x' }, fuer('paul')));
  t('fremdes Konto', fremdesKonto(fuer('paul')) && !fremdesKonto(fuer('paul', 'pa')) && !fremdesKonto(fuer('nele')) && !fremdesKonto(fuer('tessa')));
  t('ohne Nummer nichts', mitNummer(liste, ' ', fuer('nele')) === null);
}
// Ein Plan, mehrere Sportler: Die Zeile meint die Übung dessen, der gerade gewählt ist.
{
  const alle = [ue('t1', 'tr', 'tessa', '1103a'), ue('n1', 'tr', 'nele', ' 1103A'), ue('p1', 'pa', null, '1103a'), ue('x1', 'fr', null, '1103a'),
    ue('t2', 'tr', 'tessa', '1186a'), ue('n2', 'tr', 'nele', '1186a', { active: false }), ue('t3', 'tr', 'tessa', null, { name: 'Dehnen' }), ue('n3', 'tr', 'nele', null, { name: 'dehnen ' }),
    ue('k4', 'tr', null, '1200a'), ue('n4', 'tr', 'nele', '1200a'), ue('g5', 'tr', 'tessa', null, { base_code: 'drehsprung', name: 'Drehsprung' }), ue('p5', 'pa', 'paul', null, { base_code: 'drehsprung', name: 'Mein Drehsprung' })];
  const p = (id, wer) => planUebung(alle, id, fuer(wer))?.id ?? null;
  t('Zeile meint 1186a eines anderen Kontos: es zählt die eigene des Sportlers, auch ohne „Gilt für“', p('t1', 'paul') === 'p1' && p('x1', 'paul') === 'p1');
  t('seine mit derselben Nummer', p('t1', 'nele') === 'n1' && p('n1', 'tessa') === 't1' && p('n1', 'nele') === 'n1');
  t('ohne Nummer die Grundübung, sonst der Name', p('g5', 'paul') === 'p5' && p('t3', 'nele') === 'n3');
  t('seine schlägt die des Kontos, sonst gilt die des Kontos', p('k4', 'nele') === 'n4' && p('k4', 'tessa') === 'k4');
  t('hat er keine, kommt nie die eines anderen', p('t2', 'paul') === null && p('t2', 'nele') === null && p('k4', 'paul') === null && p('t3', 'paul') === null);
  t('unbekannt', p('weg', 'nele') === null);
  const davor = j(alle); p('t2', 'paul'); t('das Anzeigen legt nichts an', j(alle) === davor);
}
// ── Protokoll: Marke und Training zeigen auf verschiedene Übungen, gemeint ist dieselbe.
{
  const uebungen = [ue('t1', 'tr', 'tessa', '1186a'), ue('p1', 'pa', null, '1186a')];
  const aufloesen = (id) => planUebung(uebungen, id, fuer('paul'))?.id;
  const tr = (id, exerciseId, entries, mehr) => ({ id, date: '2026-12-22', exerciseId, entries, withRope: null, ...mehr });
  const marken = { [markeFuer('2026-12-22', 't1|0', 'paul')]: { repCount: 3 }, [markeFuer('2026-12-22', 't1|0', 'nele')]: {}, [markeFuer('2026-12-21', 't1|1')]: {} };
  const davor = j(marken);
  const zeig = (sessions) => protokollTage({ marken, sessions, heute: '2026-12-24', betreut: 'paul', aufloesen });
  let tage = zeig([tr('a', 'p1', ['success', 'fail'])]);
  t('Marke mit fremder Kennung, Training mit seiner: der Tag steht da', tage.length === 1 && tage[0].total === 2 && tage[0].succ === 1 && tage[0].items[0].repCount === 3 && j(tage[0].sessionIds) === j(['a']));
  t('… und die Marke bleibt, wie sie ist', j(marken) === davor);
  t('… auch andersherum', zeig([tr('a', 't1', ['success'])]).length === 1);
  t('am iPhone erfasst, ohne Kennung des Sportlers', zeig([tr('a', 'p1', ['fail'], { date: '2026-12-21', withRope: true })]).length === 1);
  t('anderes Seil, anderer Tag, leer, heute: nicht dabei', zeig([tr('a', 'p1', ['fail'], { withRope: true }), tr('b', 'p1', ['fail'], { date: '2026-12-20' }), tr('c', 'p1', [])]).length === 0
    && protokollTage({ marken, sessions: [tr('a', 'p1', ['fail'])], heute: '2026-12-22', betreut: 'paul', aufloesen }).length === 0);
  t('beim eigenen Sportler zählen die Marken der anderen nicht', protokollTage({ marken, sessions: [tr('a', 't1', ['fail'])], heute: '2026-12-24' }).length === 0);
  tage = zeig([tr('plan', 'p1', ['success', 'success']), tr('block', 'p1', ['fail', 'fail', 'fail'], { blockRunId: 'lauf1' })]);
  t('aus einem Block Gefahrenes zählt nicht mit und wird nicht mitgelöscht', tage[0].total === 2 && tage[0].succ === 2 && tage[0].items.length === 1 && j(tage[0].sessionIds) === j(['plan']));
  // Der Trainer fährt selbst, die Marke ohne Kennung ist seine (iphone-speichern-2).
  const eigene = [tr('x', 't1', ['success'], { date: '2026-12-21', withRope: true })];
  const beim = (eigene, wann = {}) => protokollTage({ marken, sessions: [tr('a', 'p1', ['fail'], { date: '2026-12-21', withRope: true, ...wann })], heute: '2026-12-24', betreut: 'paul', aufloesen, eigene }).length;
  t('der Trainer hat am selben Tag dieselbe Übung trainiert: nicht im Protokoll des Sportlers', beim(eigene) === 0);
  t('… Marke mit seiner Kennung gilt trotzdem', protokollTage({ marken, sessions: [tr('a', 'p1', ['fail'])], heute: '2026-12-24', betreut: 'paul', aufloesen, eigene: [tr('x', 't1', ['success'])] }).length === 1);
  t('… anderer Tag, anderes Seil, nur im Block, ohne Versuch: Die Marke gilt', [{ date: '2026-12-20' }, { withRope: false }, { blockRunId: 'l' }, { entries: [] }].every(x => beim([{ ...eigene[0], ...x }]) === 1));
  t('beim eigenen Sportler ändert es nichts', protokollTage({ marken, sessions: eigene, heute: '2026-12-24', eigene }).length === 1);
  // Dieselbe Übung doppelt angelegt, beide am selben Tag mit verschiedener Anzahl: wie am iPhone die alphabetisch letzte.
  const zahl = (m) => protokollTage({ marken: m, sessions: [tr('a', 'p1', ['fail'])], heute: '2026-12-24', aufloesen: () => 'eine' })[0]?.items[0].repCount;
  t('zwei Marken auf dieselbe Übung: die Reihenfolge im Speicher ist egal', zahl({ '2026-12-22|x|0': { repCount: 8 }, '2026-12-22|b|0': { repCount: 3 } }) === 8
    && zahl({ '2026-12-22|b|0': { repCount: 3 }, '2026-12-22|x|0': { repCount: 8 } }) === 8);
  t('nur im Block gefahren: kein Tag', zeig([tr('block', 'p1', ['fail'], { blockRunId: 'lauf1' })]).length === 0);
}
// Eine Quote gibt es nur für eine Übung, nie über mehrere zusammen.
const lauf = (baseline) => ({ baseline }), L1 = lauf({ 'ex|sattel|0': 4, 'ex|maute|1': 3, 'check|i1': 2 });
t('Durchgang mit zwei Übungen: keine Quote', j(uebungenIm(L1, undefined)) === j(['sattel', 'maute']) && !nurEineUebung(uebungenIm(L1, undefined)));
t('… danach nur eine weitergezählt: ihre Quote', j(uebungenIm(lauf({ 'ex|sattel|0': 4, 'ex|maute|1': 6, 'check|i1': 5 }), L1)) === j(['maute']));
t('mit und ohne Seil ist dieselbe Übung', nurEineUebung(uebungenIm(lauf({ 'ex|maute|0': 2, 'ex|maute|1': 3 }), undefined)));
t('nur Abgehaktes, alte Zeile ohne baseline', !nurEineUebung(uebungenIm(lauf({ 'check|i1': 2 }), undefined)) && !nurEineUebung(uebungenIm({}, L1)));
// ── Plan bearbeiten: Der Entwurf geht nie verloren und legt nichts ungefragt wieder an.
{
  const war = { id: 'a', name: 'Kür', items: [{ id: 'i1', label: 'Warm', reps: 3 }], runs: [] };
  const entwurf = { ...war, items: [...war.items, { id: 'i2', label: 'Neu' }] };
  const jetzt = { ...war, items: [{ ...war.items[0], doneCounts: { heute: 2 } }], runs: [{ id: 'r1' }] };
  const [p1] = planSichern([jetzt], entwurf, war);
  t('Entwurf: neue Zeile kommt dazu, Haken und Durchgang von unterwegs bleiben', p1.items.length === 2 && p1.items[0].doneCounts.heute === 2 && p1.runs.length === 1);
  t('anderswo gelöscht, hier geändert: Plan ist wieder da', j(planSichern([B], entwurf, war)) === j([B, entwurf]));
  t('anderswo gelöscht, hier nicht geändert: bleibt weg', j(planSichern([B], kopie(war), war)) === j([B]));
  t('neuer Plan wird angelegt', planSichern([], entwurf, null).length === 1);
  t('zweimal sichern (App im Hintergrund, dann fertig) legt nichts doppelt an', planSichern(planSichern([war], entwurf, war), { ...entwurf, name: 'X' }, entwurf)[0].items.length === 2);
  t('Modus: alter Eintrag mit Zählung, reiner Haken, Modus ohne Übung', j([{ loggable: true, exerciseId: 'e' }, { loggable: false }, { logMode: '3', loggable: false }, { logMode: 'check', loggable: true }].map(modusVon)) === j(['2', 'check', '3', 'check']));
}
// ── Durchgang: dieselbe Übung in zwei Zeilen zählt einmal, ein zu großer Abzug sinkt.
{
  const items = [{ id: 'z1', e: 'maute' }, { id: 'z2', e: 'maute' }, { id: 'z3', e: 'maute', hasRope: true }, { id: 'h1' }, { id: 'h2' }];
  const alle = { 'maute|false': ['success', 'fail', 'fail', 'success', 'success'], 'maute|true': ['fail', 'fail'] };
  const lauf = (basis = 0) => laufenderDurchgang({ items, uebungVon: (it) => (it.e ? { id: it.e } : null),
    stand: (id, seil) => ({ alle: alle[id + '|' + seil], abzug: basis, basis }), haken: () => 2, hakenBasis: () => 1 });
  t('zwei Zeilen derselben Übung: fünf Versuche, nicht zehn', lauf().total === 7 && lauf().succ === 3);
  t('mit und ohne Seil getrennt, Haken je Zeile', j(lauf().baseline) === j({ 'ex|maute|0': 5, 'ex|maute|1': 2, 'check|h1': 2, 'check|h2': 2 }) && lauf().checks === 2);
  t('nach einem Durchgang nur das Neue', lauf(4).total === 1);
  const plan = { id: 'a', runs: [{ id: 'r1', baseline: { 'ex|maute|0': 10 } }, { id: 'r2', baseline: { 'ex|maute|0': 10, 'ex|fremd|0': 8, 'ex|maute|1': 9 } }], runsBetreut: [{ id: 'r3', baseline: { 'ex|maute|0': 10 } }] };
  const davor = j(plan), neu = abzugSenken(plan, 'r2', ['ex|maute|0', 'ex|fremd|0'], 3);
  t('Abzug sinkt auf die vorhandene Zahl, auch unter der fremden Kennung; andere Läufe und Seil bleiben', j(neu.runs.map(r => r.baseline)) === j([{ 'ex|maute|0': 10 }, { 'ex|maute|0': 3, 'ex|fremd|0': 3, 'ex|maute|1': 9 }]) && j(neu.runsBetreut) === j(plan.runsBetreut));
  t('… und steigt nie', j(abzugSenken(neu, 'r2', ['ex|maute|0'], 7)) === j(neu) && j(plan) === davor);
  // Durchgang ohne Sportler aus 1.3.8, abgeschlossen um 9 Uhr: Beim betreuten zieht er nur ab, was der davor hatte.
  const alt = { id: 'r0', finishedAt: '2026-12-24T09:00:00+01:00', baseline: { 'ex|maute|0': 10 } };
  const um = (zeit, n) => ({ created: `2026-12-24T${zeit}Z`, entries: Array(n).fill('fail') });
  t('fremder Durchgang: nichts davor, nichts abgezogen', laufZiehtAb(alt, 'paul', 10, []) === 0 && laufZiehtAb(alt, 'paul', 10, [um('08:00:01', 4), { entries: ['fail'] }]) === 0);
  t('… drei davor, vier danach: drei', laufZiehtAb(alt, 'paul', 10, [um('07:59:00', 3), um('08:30:00', 4)]) === 3);
  t('… nie mehr als gespeichert', laufZiehtAb(alt, 'paul', 2, [um('07:00:00', 5)]) === 2);
  t('eigener Sportler oder Durchgang mit Sportler: der gespeicherte Abzug', laufZiehtAb(alt, null, 10, []) === 10 && laufZiehtAb({ ...alt, athleteId: 'paul' }, 'paul', 10, []) === 10 && laufZiehtAb(undefined, 'paul', 0, []) === 0);
  t('nur der fremde ist fremd', [[alt, 'paul'], [alt, null], [{ ...alt, athleteId: 'paul' }, 'paul'], [undefined, 'paul']].map(x => fremderLauf(...x)).join() === 'true,false,false,false');
  // W2: Der Tipp geht ins Training von vorhin. Der Abzug wuchs mit, und der Tipp blieb unsichtbar.
  const merk = {}, zieht = (n, da = true, key = 'fremd|r0|maute|0') => merkeAbzug(merk, key, laufZiehtAb(alt, 'paul', 10, [um('07:59:00', n)]), da);
  t('Tipps nach dem ersten Ansehen zählen', j([zieht(1, false), zieht(3), zieht(4), zieht(6)]) === '[1,3,3,3]');
  t('… werden es weniger, sinkt der Abzug; andere Zeile, eigener Merker', zieht(2) === 2 && zieht(5, true, 'fremd|r0|maute|1') === 5 && j(merk) === '{"fremd|r0|maute|0":3,"fremd|r0|maute|1":5}');
  // R2: „Aufheben“ beim Betreuten nahm den Durchgang des Trainers zurück.
  const beide = { id: 'p', runs: [alt, { ...alt, id: 'r1' }], runsBetreut: [{ ...alt, id: 'r2', athleteId: 'paul' }] };
  t('Aufheben beim Betreuten: seinen ja, den ohne Sportler nie', laufAufheben(beide, 'r2', 'paul').runsBetreut.length === 0 && j(laufAufheben(beide, 'r0', 'paul')) === j(beide));
  t('… beim eigenen Sportler auch den ohne Angabe, nur diesen', j(laufAufheben(beide, 'r0', null).runs.map(r => r.id)) === '["r1"]' && laufAufheben({ id: 'p' }, 'r0', null).runs === undefined);
  t('auch bei betreuten Sportlern', abzugSenken(plan, 'r3', ['ex|maute|0'], 0).runsBetreut[0].baseline['ex|maute|0'] === 0);
}
// ── Dritte Kategorie in der Plan-Zeile: der Eintrag geht vor, wie am iPhone.
{
  const zwei = { category_mode: 2, third_label: null }, drei = { category_mode: 3, third_label: 'Getroffen' };
  t('Name aus dem Eintrag geht vor', dritteImPlan({ logMode: '3', loggable: true, thirdLabel: ' Gestreift ' }, drei) === 'Gestreift');
  t('leerer oder fehlender Name: der der Übung', dritteImPlan({ logMode: '3', loggable: true, thirdLabel: ' ' }, drei) === 'Getroffen' && dritteImPlan({ logMode: '2', loggable: true }, drei) === 'Getroffen');
  t('„3 Kategorien“ im Plan gilt auch bei einer Übung mit zweien', dritteImPlan({ logMode: '3', loggable: true }, zwei) === '');
  t('sonst zwei Knöpfe', dritteImPlan({ logMode: '2', loggable: true, thirdLabel: 'alt' }, zwei) === null && dritteImPlan({ loggable: true }, zwei) === null);
}
// ── Übernahme: Tipps von heute aus der alten Fassung, ohne Seil-Teil im Schlüssel.
{
  const plaene = [{ items: [{ exerciseId: 'a' }] }, { items: [{ exerciseId: 'maute', hasRope: true }] }], v = ['success', 'fail'];
  t('Zeile steht im zweiten Plan: mit Seil', j(pufferMitSeil({ maute: v, a: v }, [], plaene)) === j({ 'maute|1': v, 'a|0': v }));
  t('das geschriebene Training entscheidet vor dem Plan', j(pufferMitSeil({ maute: v }, [{ exerciseId: 'maute', withRope: false }], plaene)) === j({ 'maute|0': v }));
  t('Training ohne Seil-Angabe: dann der Plan', j(pufferMitSeil({ maute: v }, [{ exerciseId: 'maute', withRope: null }], plaene)) === j({ 'maute|1': v }));
  t('neue Schlüssel und Leeres bleiben', j(pufferMitSeil({ 'maute|0': v }, [], plaene)) === j({ 'maute|0': v }) && j(pufferMitSeil(null, [], [null])) === '{}');
}
// ── Kacheln des offenen Plans.
{
  const h = (id) => ({ id, loggable: false }), u = (id) => ({ id, loggable: true }), bild = (l) => planKacheln(l).map(g => `${g.art}${g.ab}:${g.items.map(x => x.id).join('')}`).join(' ');
  t('je Übung eine Kachel, Haken hintereinander teilen sich eine', bild([h('a'), h('b'), u('c'), u('d'), h('e')]) === 'haken0:ab uebung2:c uebung3:d haken4:e');
  t('getrennte Haken bleiben getrennt, die Reihenfolge des Plans gilt', bild([h('a'), u('b'), h('c')]) === 'haken0:a uebung1:b haken2:c');
  t('ohne Angabe wird abgehakt; leer und fehlend', bild([{ id: 'x' }]) === 'haken0:x' && bild([]) === '' && bild(undefined) === '');
}
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
