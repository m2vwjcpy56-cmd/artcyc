// node docs/warteschlange-test.mjs — nachsenden ohne Verlust, ohne Browser.
import { stufenZu, abarbeiten, allein, aufsetzen, einblenden, einreihen, istAblehnung, istNurHier, liesSpeicher, mitZeitgrenze, nacheinander, schluessel,
  grundlage, nurGeaendertes, ohneSportler, schreibeUm, schreibSpeicher, uebungErsetzen, unterschied, vermerke, versucheVon, versucheZusammen, vorhandeneZu } from '../src/lib/warteschlange.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
console.warn = () => {};
const op = (id, v = 1, action = 'upsert', entity = 'session') => ({ entity, action, row: { id, v } });
let liste = []; const lies = () => JSON.parse(JSON.stringify(liste)), schreib = l => { liste = l; };
const NETZ = new TypeError('Failed to fetch'), NEIN = { code: '42501', message: 'RLS' };
// Einzeln hinsehen: `je` bekommt jeden Vorgang des Pakets, der erste Fehler zählt fürs Ganze.
const einzeln = (je) => async (paket) => { for (const o of paket) { const f = await je(o); if (f) return f; } return null; };
const lauf = (je, darf, mehr) => abarbeiten({ lies, schreib, sende: einzeln(je), darf, ...mehr });

liste = [op('a'), op('b')]; let raus = [];
t('beide angekommen', await lauf(async o => { raus.push(o.row.id); }) === 2 && raus.join() === 'a,b' && !liste.length);
liste = [op('a')]; raus = [];
await lauf(async o => { raus.push(o.row.id); if (o.row.id === 'a') schreib(einreihen(lies(), [op('neu')])); });
t('während des Sendens erfasst: geht mit', raus.join() === 'a,neu' && !liste.length);
liste = [op('a')];
await lauf(async o => { if (o.row.id === 'a') { schreib(einreihen(lies(), [op('neu')])); return; } return NETZ; });
t('… und bleibt stehen, wenn es nicht durchkommt', liste.length === 1 && liste[0].row.id === 'neu');
liste = [op('a', 1)]; raus = [];
await lauf(async o => { raus.push(o.row.v); if (o.row.v === 1) schreib(einreihen(lies(), [op('a', 2)])); });
t('während des Sendens geändert: neuer Stand zuletzt', raus.join() === '1,2' && !liste.length);
liste = [op('a')]; raus = [];
await lauf(async o => { raus.push(o.action); if (o.action === 'upsert') schreib(einreihen(lies(), [op('a', 1, 'delete')])); });
t('während des Sendens gelöscht: Löschen zuletzt', raus.join() === 'upsert,delete' && !liste.length);
liste = [op('a'), op('b'), op('c')]; raus = [];
t('Abgelehntes hält den Rest nicht auf', await lauf(async o => (o.row.id === 'a' ? NEIN : null)) === 2 && liste.map(o => o.row.id).join() === 'a');
t('… und ist als abgelehnt gekennzeichnet', liste[0].abgelehnt.code === '42501' && liste[0].abgelehnt.message === 'RLS');
let mal = 0;
await lauf(async () => { mal++; return NEIN; }, undefined, { auchAbgelehnte: false });
t('Abgelehntes geht im Takt nicht noch einmal raus', mal === 0 && liste.length === 1);
t('… auf Wunsch schon, und kommt es an, ist es weg', await lauf(async () => {}) === 1 && !liste.length);
liste = [{ ...op('a'), abgelehnt: NEIN }];
t('eine neue Änderung versucht es von selbst wieder', !einreihen(liste, [op('a', 2, 'update')])[0].abgelehnt);
liste = [op('a'), op('b')]; raus = [];
await lauf(async o => { raus.push(o.row.id); throw NETZ; });
t('kein Netz: nach dem ersten Versuch Schluss, nichts weg', raus.join() === 'a' && liste.length === 2);
liste = [op('a'), op('b', 1, 'upsert', 'competition')]; let konto = true;
await lauf(async () => { konto = false; }, () => konto);
t('Kontowechsel mittendrin: nur das Erste', liste.map(o => o.row.id).join() === 'b');
liste = [op('a')]; mal = 0;
await abarbeiten({ lies, schreib: () => {}, sende: async () => { mal++; } });
t('Speicher gesperrt: keine Endlosschleife', mal === 1);
liste = []; t('leer', await lauf(async () => { throw 1; }) === 0);

// Pakete
liste = Array.from({ length: 250 }, (_, i) => op('s' + i)); let pakete = [];
t('großer Import: in Paketen statt Zeile für Zeile', await abarbeiten({ lies, schreib, sende: async p => { pakete.push(p.length); } }) === 250 && pakete.join() === '100,100,50' && !liste.length);
liste = Array.from({ length: 250 }, (_, i) => op('s' + i)); pakete = [];
t('eine faule Zeile im Import: nur sie bleibt liegen', await abarbeiten({ lies, schreib, sende: async p => { pakete.push(p.length); return p.some(o => o.row.id === 's120') ? NEIN : null; } }) === 249
  && liste.map(o => o.row.id).join() === 's120' && liste[0].abgelehnt && pakete.length < 25);
liste = [op('a', 1, 'delete'), op('b'), op('c', 1, 'delete')]; pakete = [];
await abarbeiten({ lies, schreib, sende: async p => { pakete.push(p.map(o => o.action + o.row.id).join('+')); } });
t('nur Gleichartiges zusammen', pakete.join() === 'deletea+deletec,upsertb');
liste = [{ entity: 'competition', action: 'upsert', row: { id: 'gross', t: 'x'.repeat(50000) } }, { entity: 'competition', action: 'upsert', row: { id: 'gross2', t: 'x'.repeat(50000) } }]; pakete = [];
await abarbeiten({ lies, schreib, sende: async p => { pakete.push(p.length); } });
t('dicke Zeilen einzeln', pakete.join() === '1,1');
t('Ablehnung oder Störung', istAblehnung(NEIN) && istAblehnung({ code: '23503' }) && istAblehnung({ code: 'PGRST204' })
  && !istAblehnung(NETZ) && !istAblehnung({ code: '' }) && !istAblehnung({ code: '57014' }) && !istAblehnung({ code: 'PGRST301' }) && !istAblehnung({ code: '40001' }));

t('Reihenfolge: Programm vor Wettkampf, Übung vor Training', einreihen([op('w', 1, 'upsert', 'competition'), op('s')], [op('p', 1, 'upsert', 'program'), op('u', 1, 'upsert', 'exercise')]).map(o => o.row.id).join() === 'u,p,s,w');
const feld = (id, f, action = 'update') => ({ entity: 'session', action, row: { id, ...f } });
t('zwei Teiländerungen ergänzen sich', JSON.stringify(einreihen([feld('a', { notes: 'x' })], [feld('a', { date: 'd' })])[0]) === JSON.stringify(feld('a', { notes: 'x', date: 'd' })));
t('Teiländerung auf Neuem: bleibt eine ganze Zeile', JSON.stringify(einreihen([feld('a', { notes: 'x', v: 1 }, 'upsert')], [feld('a', { v: 2 })])[0]) === JSON.stringify(feld('a', { notes: 'x', v: 2 }, 'upsert')));

// Unterschied zweier Stände
const zeile = x => ({ name: x.name || '', punkte: x.punkte, liste: x.liste || [] });
const U1 = '11111111-1111-4111-8111-111111111111', U2 = '22222222-2222-4222-8222-222222222222', U3 = '33333333-3333-4333-8333-333333333333';
const vor = [{ id: U1, name: 'A', punkte: 1 }, { id: U2, name: 'B', punkte: 2 }];
t('nichts geändert, nichts gesendet', unterschied(vor, vor.map(x => ({ ...x })), 'program', zeile).length === 0);
const u1 = unterschied(vor, [{ ...vor[0], punkte: 5 }, vor[1]], 'program', zeile, { info: x => ({ name: x.name }) });
t('nur das geänderte Feld', JSON.stringify(u1) === JSON.stringify([{ entity: 'program', action: 'update', info: { name: 'A' }, row: { id: U1, punkte: 5 } }]));
const u2 = unterschied(vor, [vor[0], { id: U3, name: 'C' }], 'program', zeile);
t('neu = ganze Zeile, weg = löschen', u2.map(o => o.action).join() === 'upsert,delete' && u2[0].row.name === 'C' && u2[0].row.id === U3 && u2[1].row.id === U2);
t('Import-Kennung wird ersetzt', /^[0-9a-f-]{36}$/.test(unterschied([], [{ id: 'imp_1' }], 'session', zeile)[0].row.id));
t('alles weg: veralteter Stand, kein Löschwunsch', unterschied(vor, [], 'session', zeile).length === 0);
t('das einzige löschen geht', unterschied([vor[0]], [], 'session', zeile)[0].action === 'delete');
t('alles ersetzen löscht das Alte', unterschied(vor, [{ id: U3 }], 'session', zeile).filter(o => o.action === 'delete').length === 2);
t('nicht verglichene Felder', unterschied(vor, [{ ...vor[0], name: 'Z' }, vor[1]], 'session', zeile, { ohne: ['name'] }).length === 0);
t('leeres Feld wird geleert, nicht vergessen', unterschied(vor, [{ ...vor[0], punkte: undefined }, vor[1]], 'session', zeile)[0].row.punkte === null);

// Bögen: die ganze Wertung reist mit, falls am Server inzwischen eine andere Kopie steht.
const wk = (f, bogen) => ({ entity: 'competition', action: 'update', row: { id: 'w', ...f }, ...(bogen ? { bogen } : {}) });
const kop = (...c) => ({ program_snapshot: c.map(code => ({ code, points: 1 })) });
const ganzer = { table1: [1], table2: [2], pdf_ref: kop('1a', '2a') };
const zweimal = einreihen([wk({ table1: [1] }, ganzer)], [wk({ location: 'Ulm' })])[0];
t('Bogen: danach nur der Ort, die Wertung reist weiter mit', JSON.stringify(zweimal.bogen) === JSON.stringify(ganzer) && Object.keys(zweimal.row).join() === 'id,table1,location');
t('Bogen: die Liste zeigt Zeilen und Kopie als Paar', JSON.stringify(einblenden([{ id: 'w', table1: [9], table2: [8], pdf_ref: kop('2a') }], [zweimal], 'competition')[0].table2) === '[2]'
  && JSON.stringify(einblenden([{ id: 'w', table1: [9], table2: [8], pdf_ref: kop('1a', '2a') }], [zweimal], 'competition')[0].table2) === '[8]');
liste = [wk({ table1: [1] }, ganzer), { ...wk({ table1: [1] }, ganzer), row: { id: 'w2', table1: [1] } }]; pakete = [];
await abarbeiten({ lies, schreib, sende: async p => { pakete.push(p.length); } });
t('Bogen: jeder einzeln', pakete.join() === '1,1' && !liste.length);

// Blöcke eines Programms: je Kennung auf den Serverstand, siehe planAbgleich.
const bl = (id, name = id) => ({ id, name, idx: [0, 1] });
const block = (vorher, nachher) => ({ entity: 'program', action: 'update', row: { id: 'p', blocks: nachher }, basis: vorher });
const namen = (dort, q) => aufsetzen({ blocks: dort }, q).blocks.map(b => b.name).join();
const neuer = block([bl('a')], [bl('a'), bl('web')]);
t('Blöcke: beide legen einen an', namen([bl('a'), bl('iphone')], neuer) === 'a,iphone,web');
t('Blöcke: umbenannt hier, dort dazu und gelöscht', namen([bl('a'), bl('iphone')], block([bl('a'), bl('b')], [bl('a', 'A2'), bl('b')])) === 'A2,iphone');
t('Blöcke: gelöscht hier trifft nur den einen', namen([bl('a'), bl('b'), bl('iphone')], block([bl('a'), bl('b')], [bl('a')])) === 'a,iphone');
t('Blöcke: ohne Grundlage (ältere Fassung) wie bisher', namen([bl('a'), bl('iphone')], { ...neuer, basis: undefined }) === 'a,web');
const zwei = einreihen([neuer], [block([bl('a'), bl('web')], [bl('a'), bl('web'), bl('web2')])])[0];
t('Blöcke: zwei Änderungen nacheinander', namen([bl('a'), bl('iphone')], zwei) === 'a,iphone,web,web2');
const doch = einreihen([neuer], [block([bl('a'), bl('web')], [bl('a')])])[0];
t('Blöcke: zurückgenommen, obwohl die Antwort verloren ging', namen([bl('a'), bl('web'), bl('iphone')], doch) === 'a,iphone' && namen([bl('a')], doch) === 'a');
const ganz = einreihen([neuer], [{ entity: 'program', action: 'update', row: { id: 'p', name: 'Kür 2' } }])[0];
t('Blöcke: Name dazu, Grundlage bleibt', ganz.row.name === 'Kür 2' && namen([bl('a'), bl('iphone')], ganz) === 'a,iphone,web');
t('Blöcke: neues Programm bleibt ein ganzer Vorgang', JSON.stringify(einreihen([{ entity: 'program', action: 'upsert', row: { id: 'p', name: 'K', blocks: [bl('a')] } }], [neuer])[0])
  === JSON.stringify({ entity: 'program', action: 'upsert', row: { id: 'p', name: 'K', blocks: [bl('a'), bl('web')] } }));
t('Blöcke: die Liste zeigt beide', einblenden([{ id: 'p', blocks: [bl('a'), bl('iphone')] }], [neuer], 'program')[0].blocks.length === 3);
// Neues Programm: es kam an, nur die Antwort nicht, und am iPhone kam ein Block dazu.
const frisch = { entity: 'program', action: 'upsert', row: { id: 'p', name: 'K', blocks: [bl('a')] }, basis: [bl('a')] };
t('Neues Programm: noch einmal schicken nimmt nichts weg', namen([bl('a'), bl('iphone')], frisch) === 'a,iphone');
t('Neues Programm: nie angekommen, dann ganz', JSON.stringify(aufsetzen(null, frisch)) === JSON.stringify(frisch.row));
const danach = einreihen([frisch], [neuer])[0];
t('Neues Programm: hier noch ein Block dazu', danach.action === 'upsert' && danach.row.name === 'K' && namen([bl('a'), bl('iphone')], danach) === 'a,iphone,web' && namen(undefined, danach) === 'a,web');
const zurueck = einreihen([danach], [block([bl('a'), bl('web')], [bl('web')])])[0];
t('Neues Programm: hier gelöscht, bleibt gelöscht', namen([bl('a'), bl('iphone')], zurueck) === 'iphone,web' || namen([bl('a'), bl('iphone')], zurueck) === 'web,iphone');
liste = [frisch, { ...frisch, row: { ...frisch.row, id: 'p2' } }]; pakete = [];
await abarbeiten({ lies, schreib, sende: async p => { pakete.push(p.length); } });
t('Neues Programm: jedes einzeln', pakete.join() === '1,1' && !liste.length);
liste = [neuer, { ...neuer, row: { ...neuer.row, id: 'p2' } }]; pakete = [];
await abarbeiten({ lies, schreib, sende: async p => { pakete.push(p.length); } });
t('Blöcke: jedes Programm einzeln', pakete.join() === '1,1' && !liste.length);

const um = schreibeUm([{ entity: 'session', action: 'upsert', row: { id: 'a', athlete_id: 'alt' }, abgelehnt: NEIN }, op('b'),
  { entity: 'session', action: 'delete', row: { id: 'c' }, info: { athlete_id: 'alt' } }], 'alt', 'neu');
t('Zusammenführen: Wartendes zieht mit um', um[0].row.athlete_id === 'neu' && !um[0].abgelehnt && um[1].row.athlete_id === undefined && um[2].info.athlete_id === 'neu' && !('athlete_id' in um[2].row));

// Sportler gelöscht (I8)
{
  const o = (id, entity, action, row, athlete_id) => ({ entity, action, row: { id, ...row }, ...(athlete_id ? { info: { athlete_id } } : {}), abgelehnt: NEIN });
  const alle = [o('neu', 'session', 'upsert', { athlete_id: 'weg' }), o('geändert', 'competition', 'update', { name: 'x' }, 'weg'), o('fb', 'feedback', 'delete', {}, 'weg'),
    o('prog', 'program', 'upsert', { athlete_id: 'weg', name: 'Kür' }), o('üb', 'exercise', 'update', { name: 'y' }, 'weg'),
    o('da', 'session', 'upsert', { athlete_id: 'bleibt' }, 'bleibt'), o('verschoben', 'session', 'update', { athlete_id: 'bleibt' }, 'weg')];
  const rest = ohneSportler(alle, 'weg'), hat = (id) => rest.find(x => x.row.id === id);
  t('Sportler gelöscht: Training, Wettkampf und Feedback gehen mit', ['neu', 'geändert', 'fb'].every(id => !hat(id)));
  t('… sein Programm und seine Übung bleiben ohne ihn', hat('prog').row.athlete_id === null && hat('prog').row.name === 'Kür' && !hat('prog').abgelehnt && !('athlete_id' in hat('üb').row));
  t('… das der anderen bleibt, wie es war', hat('da') === alle[5] && hat('verschoben').row.athlete_id === 'bleibt');
  t('… wartet nichts von ihm, bleibt die Liste', ohneSportler(alle, 'niemand') === alle);
}

const fach = {}; let voll = false;
globalThis.localStorage = { getItem: k => fach[k] ?? null, setItem: (k, v) => { if (voll) throw new Error('voll'); fach[k] = v; } };
t('Speicher: hin und zurück', schreibSpeicher('k', [1]) && liesSpeicher('k', []).join() === '1' && !istNurHier('k'));
voll = true;
t('Speicher voll: ehrlich sagen, trotzdem behalten', schreibSpeicher('k', [1, 2]) === false && liesSpeicher('k', []).join() === '1,2' && istNurHier('k'));
voll = false;
t('… und wieder ablegen, sobald Platz ist', schreibSpeicher('k', [3]) && !istNurHier('k') && fach.k === '[3]' && liesSpeicher('leer', []).length === 0);

t('je Zeile nur der letzte Stand', einreihen([op('a', 1), op('b')], [op('a', 2)]).map(o => o.row.id + o.row.v).join() === 'a2,b1');
t('gleiche Kennung, andere Art: getrennt', einreihen([op('a')], [op('a', 1, 'upsert', 'program')]).length === 2);
t('Löschen ersetzt Anlegen', einreihen([op('a')], [op('a', 1, 'delete')])[0].action === 'delete');
t('Schlüssel', schluessel(op('a')) === 'session:a');

const server = [{ id: 'x', v: 0, name: 'S' }, { id: 'y', v: 0 }];
const e = einblenden(server, [op('neu'), op('x', 5), op('y', 1, 'delete'), op('p', 1, 'upsert', 'program')], 'session');
t('einblenden: neu, geändert, gelöscht, fremde Art', JSON.stringify(e) === JSON.stringify([{ id: 'x', v: 5, name: 'S' }, { id: 'neu', v: 1 }]));
t('einblenden: Teiländerung nur auf Bekanntes', JSON.stringify(einblenden(server, [feld('x', { v: 7 }), feld('weg', { v: 1 })], 'session')) === JSON.stringify([{ id: 'x', v: 7, name: 'S' }, { id: 'y', v: 0 }]));
const ausVorrat = [{ id: 'x', entries: ['success'], ausVorrat: true }];
t('einblenden: eigener Zählerstand auf ein Training aus dem Vorrat, dann zählt es weiter', einblenden(ausVorrat, [feld('x', { entries: ['success', 'fail'] })], 'session')[0].ausVorrat === false);
t('… eine Notiz allein nicht', einblenden(ausVorrat, [feld('x', { notes: 'n' })], 'session')[0].ausVorrat === true);
t('Serverstand bleibt unberührt', server[0].v === 0 && einblenden(null, [], 'session').length === 0);

const z = await mitZeitgrenze(new Promise(() => {}), 20);
t('hängende Anfrage gilt als kein Netz', z.error && !z.error.code);
t('schnelle Antwort bleibt', (await mitZeitgrenze(Promise.resolve({ error: null, data: 1 }), 20)).data === 1);
{
  // Das Lesen hing über die Zeitgrenze, der nächste Versuch war schon durch: Die alte Anfrage schreibt nichts mehr.
  let server = 0, fertig;
  const alt = mitZeitgrenze(async (frist) => { await new Promise(r => setTimeout(r, 60)); if (!frist.vorbei) server = 2; fertig = true; return { error: null }; }, 20);
  const r = await alt; server = 3; await new Promise(w => setTimeout(w, 90));
  t('verspätete Anfrage überschreibt nichts', !!r.error && fertig && server === 3);
}

Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
let frei; const erster = allein(() => new Promise(r => { frei = () => r(7); }));
t('zweiter Durchgang wartet nicht, er lässt es', await allein(async () => 9) === 0);
frei(); t('erster läuft zu Ende', await erster === 7);
t('danach wieder frei', await allein(async () => 9) === 9);
await allein(async () => { throw new Error('x'); }).catch(() => {});
t('nach einem Fehler wieder frei', await allein(async () => 9) === 9);
// Der Takt schickt alle 20 Sekunden nach. Hängt der Server länger, darf sich nichts stauen (W3).
{
  let los = 0, fertig; const takt = nacheinander(() => { los++; return new Promise((ja, nein) => { fertig = [ja, nein]; }); });
  const a = takt(); takt(); takt();
  t('solange einer läuft, beginnt kein zweiter', los === 1);
  fertig[0](5);
  t('… und alle bekommen sein Ergebnis', await a === 5);
  const b = takt(); fertig[1](new Error('x')); await b.catch(() => {});
  takt();
  t('danach, auch nach einem Fehler, geht der nächste los', los === 3);
}
// Versuche eines Trainings: beide Seiten zählen weiter
const V = (x) => [...x], zus = (neu, dort, basis) => versucheZusammen(V(neu), V(dort), V(basis)).join('');
t('Versuche: angehängt auf beiden Seiten', zus('sfs', 'sfff', 'sf') === 'sfffs');
t('… hier gestrichen, dort angehängt', zus('s', 'sfx', 'sf') === 'sx');
t('… hier umgestellt, dort angehängt', zus('ff', 'sfx', 'sf') === 'ffx');
t('… dort umgestellt und gestrichen, hier angehängt', zus('sfsx', 'ff', 'sfs') === 'ffx');
t('… nur eine Seite geändert', zus('sfx', 'sf', 'sf') === 'sfx' && zus('sf', 'sfx', 'sf') === 'sfx' && zus('', 'sf', 'sf') === '');
const vers = (e, rep_counts = null) => ({ entries: V(e), rep_counts });
const tr = (neu, basis, mehr) => ({ entity: 'session', action: 'update', row: { id: 't', ...vers(neu) }, basis: vers(basis), ...mehr });
const E = (z) => z.entries.join('');
t('Aufwertung wandert mit ihrem Versuch', JSON.stringify(aufsetzen(vers('sfx', [2, 0, 3]), { row: vers('sfs', [2, 0, 1]), basis: vers('sf', [2, 0]) })) === JSON.stringify({ entries: V('sfxs'), rep_counts: [2, 0, 3, 1] }));
t('… ohne Aufwertung bleibt es leer', aufsetzen(vers('sf'), tr('sfs', 'sf')).rep_counts === null);
t('eine alte Fassung ohne Grundlage schreibt wie bisher', E(aufsetzen(vers('sfff'), feld('t', { entries: V('sfs') }))) === 'sfs');
// Ein nachgebauter Server: `weg` = geschrieben, aber die Antwort kommt nicht an.
let dort = null, weg = false;
const sendeT = async ([o]) => {
  const von = grundlage(dort, o), neu = aufsetzen(dort, { row: o.row, basis: von });
  schreib(vermerke(lies(), o, { basis: von, gesendet: { von: versucheVon(o.row), als: versucheVon(neu), davor: versucheVon(dort) } }));
  dort = JSON.parse(JSON.stringify(neu)); return weg ? NETZ : null;
};
const nach = () => abarbeiten({ lies, schreib, sende: sendeT });
const tippe = (neu, basis) => { liste = einreihen(lies(), [tr(neu, basis)]); };
dort = vers('sf'); liste = []; weg = true; tippe('sfs', 'sf'); await nach(); weg = false;
t('Antwort verloren: wartet noch, steht aber dort', liste.length === 1 && E(dort) === 'sfs');
t('… in der Liste nicht doppelt', E(einblenden([{ id: 't', ...dort }], liste, 'session')[0]) === 'sfs');
dort.entries.push('x'); await nach();
t('… noch einmal gesendet: nichts doppelt, der vom iPhone bleibt', !liste.length && E(dort) === 'sfsx');
dort = vers('sf'); weg = true; tippe('sfs', 'sf'); await nach(); await nach(); await nach(); dort.entries.push('x'); weg = false; tippe('sfsf', 'sfs'); await nach();
t('… mehrmals verloren, dann weitergetippt', !liste.length && E(dort) === 'sfsxf');
dort = null; weg = true; liste = [{ ...tr('s', 's'), action: 'upsert' }]; await nach(); dort.entries.push('x'); weg = false; tippe('sf', 's'); await nach();
t('neu angelegt, Antwort verloren, beide zählen weiter', !liste.length && E(dort) === 'sxf');
// Der Plan schickt ein eben angelegtes Training noch einmal ganz, solange die Liste es nicht zeigt.
const neues = (e) => ({ ...tr(e, e), action: 'upsert' });
dort = null; liste = einreihen([neues('s')], [neues('sf')]);
t('neu, zweimal ganz: die Grundlage bleibt die erste', E(liste[0].basis) === 's' && E(liste[0].row) === 'sf');
dort = vers('s'); liste = [neues('sf')]; await nach();
t('… dort steht noch der frühere Stand: nichts fällt weg', E(dort) === 'sf');
t('Blöcke sind keine Versuche', E(aufsetzen({ entries: V('s'), blocks: [] }, { row: { entries: V('sf'), blocks: [] }, basis: [] })) === 'sf');
dort = vers('sf'); liste = []; tippe('sfs', 'sf'); let einmal = true;
await abarbeiten({ lies, schreib, sende: async (p) => { const a = await sendeT(p); if (einmal) { einmal = false; tippe('sfsf', 'sfs'); dort.entries.push('x'); } return a; } });
t('während des Sendens weitergetippt: jeder zählt einmal', !liste.length && E(dort) === 'sfsxf');
dort = vers('sf'); liste = []; tippe('sfs', 'sf'); tippe('sfsf', 'sfs'); tippe('sfs', 'sfsf'); dort.entries.push('x'); await nach();
t('ohne Netz getippt und zurückgenommen', E(dort) === 'sfxs');
liste = [feld('t', { entries: V('sfs') })]; dort = vers('sf'); tippe('sfsf', 'sfs');
t('wartet noch etwas aus der Fassung davor: der ganze Stand gilt', !liste[0].basis && E(liste[0].row) === 'sfsf');
liste = [feld('t', { notes: 'n' })]; tippe('sfs', 'sf');
t('nur eine Notiz wartete: die Grundlage kommt dazu', liste[0].row.notes === 'n' && E(liste[0].basis) === 'sf');
const offenes = { id: 't', entries: V('sf'), notes: '', date: 'd1' };
t('Fenster offen, Liste neuer: nur das Geänderte gilt', JSON.stringify(nurGeaendertes({ ...offenes, entries: V('sfx'), notes: 'iPhone' }, offenes, { ...offenes, entries: V('sfs'), notes: null, date: 'd2' }))
  === JSON.stringify({ id: 't', entries: V('sfxs'), notes: 'iPhone', date: 'd2' }));
// Taktische Stufen gehören zu ihrem Versuch.
const gl = (a, b) => JSON.stringify(a) === JSON.stringify(b);
t('ein Versuch weniger: seine Stufe geht mit', gl(stufenZu(['success', 'fail'], [2, 3, 0]), [2, 0]));
t('kein Versuch mit Stufe mehr: leer', stufenZu(['fail'], [2]) === null && stufenZu(['success'], null) === null && stufenZu([], [1]) === null);
t('ein neuer Versuch beginnt ohne Stufe', gl(stufenZu(['success', 'success'], [2]), [2, 0]));
const mitStufe = { id: 't', entries: ['success', 'success'], repCounts: [2, 1] };
t('Fenster offen: das iPhone hängt an, die Stufen bleiben bei ihren Versuchen',
  gl(nurGeaendertes({ ...mitStufe, entries: [...mitStufe.entries, 'success'], repCounts: [2, 1, 3] }, mitStufe, { ...mitStufe, entries: ['success', 'fail'], repCounts: [2, 0] }),
    { id: 't', entries: ['success', 'fail', 'success'], repCounts: [2, 0, 3] }));
t('Stufe weg: ausdrücklich leer', nurGeaendertes(mitStufe, mitStufe, { ...mitStufe, entries: [], repCounts: null }).repCounts === null);
t('nur eine Notiz: Stufen aus Nullen bleiben, wie sie sind', gl(nurGeaendertes({ id: 't', entries: ['fail'], repCounts: [0] }, { id: 't', entries: ['fail'], repCounts: [0] }, { id: 't', entries: ['fail'], repCounts: [0], notes: 'n' }).repCounts, [0]));

// ── Dieselbe Übungsnummer entstand inzwischen an einem anderen Gerät (23505).
{
  const DOPPELT = { code: '23505', message: 'exercises_owner_athlete_code_uniq' }, OHNE = { code: '23503', message: 'sessions_exercise_id_fkey' };
  const uebung = (id, mehr) => ({ id, owner_id: 'k1', athlete_id: 'a1', uci_code: '1186a', base_code: null, active: true, ...mehr });
  let server;
  const nr = (x) => String(x.uci_code || '').trim().toLowerCase();
  // Wie im Betrieb: abgelehnt → nachsehen → umschreiben. Trainings brauchen ihre Übung.
  const senden = einzeln(async (o) => {
    if (o.entity !== 'exercise') return server.exercise.some(e => e.id === (o.row.exercise_id || o.row.exercises?.[0].exerciseId)) ? void server.rest.push(o.row) : OHNE;
    if (!server.exercise.some(e => e.id !== o.row.id && e.athlete_id === o.row.athlete_id && nr(e) === nr(o.row))) return void server.exercise.push(o.row);
    const da = vorhandeneZu(o.row, server.exercise);
    if (!da) return DOPPELT;
    schreib(uebungErsetzen(lies(), o.row.id, da.id));
    return null;
  });
  const wartend = () => einreihen([], [
    ...['t1', 't2', 't3'].map(id => ({ entity: 'session', action: 'upsert', row: { id, exercise_id: 'hier' }, basis: { entries: [] } })),
    { entity: 'program', action: 'update', row: { id: 'p', exercises: [{ exerciseId: 'hier' }] } },
    { entity: 'exercise', action: 'upsert', row: uebung('hier') }]);
  server = { exercise: [uebung('dort', { uci_code: ' 1186A' })], rest: [] }; liste = wartend();
  await abarbeiten({ lies, schreib, sende: senden });
  t('ohne Netz angelegt, die Nummer gibt es inzwischen: eine Übung, alles hängt daran, nichts wartet', !liste.length && server.exercise.length === 1
    && server.rest.map(r => r.exercise_id || r.exercises[0].exerciseId).join() === 'dort,dort,dort,dort');
  server = { exercise: [uebung('dort')], rest: [] }; liste = wartend().map(o => ({ ...o, abgelehnt: o.entity === 'exercise' ? DOPPELT : OHNE }));
  await abarbeiten({ lies, schreib, sende: senden });
  t('schon als abgelehnt vorgemerkt: löst sich ebenso', !liste.length && server.rest.length === 4);
  server = { exercise: [uebung('dort')], rest: [] };
  t('… schon beim Umschreiben, damit es im Takt mitgeht', uebungErsetzen(wartend().map(o => ({ ...o, abgelehnt: OHNE })), 'hier', 'dort').every(o => !o.abgelehnt));
  const andere = { entity: 'session', action: 'upsert', row: { id: 't9', exercise_id: 'x' }, abgelehnt: NEIN };
  t('Fremdes bleibt unberührt', uebungErsetzen([andere], 'hier', 'dort')[0] === andere);
  // Hier kam eine archivierte zurück, ohne Netz, und dort gibt es schon eine aktive.
  const zurueck = (mehr) => [{ entity: 'exercise', action: 'update', row: { id: 'hier', active: true, ...mehr }, abgelehnt: DOPPELT },
    { entity: 'session', action: 'upsert', row: { id: 't1', exercise_id: 'hier' } }, { entity: 'session', action: 'update', row: { id: 'alt', notes: 'x' } }];
  t('archivierte zurückgeholt: sie bleibt archiviert, das neue Training zieht um, ein altes nicht', gl(uebungErsetzen(zurueck(), 'hier', 'dort'),
    [{ entity: 'session', action: 'upsert', row: { id: 't1', exercise_id: 'dort' } }, { entity: 'session', action: 'update', row: { id: 'alt', notes: 'x' } }]));
  t('… was sonst an ihr geändert wurde, geht noch hinaus', gl(uebungErsetzen(zurueck({ third_label: 'Halb' }), 'hier', 'dort')[0].row, { id: 'hier', third_label: 'Halb' }));
  server = { exercise: [uebung('dort', { active: false }), uebung('dort2', { athlete_id: 'a2' }), uebung('dort3', { deleted_at: 'x' }), uebung('dort4', { owner_id: 'k2' })], rest: [] };
  t('archiviert, gelöscht, anderer Sportler, anderes Konto: nicht die vorhandene', !vorhandeneZu(uebung('hier'), server.exercise));
  t('… eine leere Nummer passt nie', !vorhandeneZu(uebung('hier', { uci_code: '' }), [uebung('dort', { uci_code: '' })]));
  t('… gleiche Grundübung schon', vorhandeneZu(uebung('hier', { uci_code: null, base_code: 'B1' }), [uebung('dort', { base_code: 'b1' })])?.id === 'dort');
  t('… für das ganze Konto', vorhandeneZu(uebung('hier', { athlete_id: null }), [uebung('a'), uebung('b', { athlete_id: undefined })])?.id === 'b');
  t('… steht die eigene schon dort, ist es die eigene', vorhandeneZu(uebung('hier'), [uebung('dort'), uebung('hier')])?.id === 'hier');
  server = { exercise: [uebung('dort', { uci_code: '1186a' })], rest: [] }; liste = wartend();
  await abarbeiten({ lies, schreib, sende: einzeln(async (o) => (o.entity === 'exercise' ? DOPPELT : OHNE)) });
  t('keine vorhandene zu finden: der Eintrag bleibt sichtbar stehen', liste.length === 5 && liste[0].entity === 'exercise' && liste[0].abgelehnt.code === '23505');
}

console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
