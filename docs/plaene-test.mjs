// node docs/plaene-test.mjs — Trainingspläne: Web und iPhone teilen einen Snapshot.
import { abgleichen, aenderungen, anwenden, einarbeiten, erledigt, istLeer, istMarkeVon, markeFuer, vormerken } from '../src/lib/plaene.js';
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

t('Felder: nur geänderte', j(anwenden({ x: 1, y: 2, trainingPlans: [A] }, { felder: { y: 3 } })) === j({ x: 1, y: 3, trainingPlans: [A] }));
t('erledigt: Gelöschtes zählt', istLeer(erledigt({ plaene: { a: null } }, { plaene: { a: null } })));

// Markierungen: eigene in der Schreibweise des iPhones, betreute mit Kennung dahinter.
const eigene = markeFuer('2026-12-23', 'ex1|0', null), lenas = markeFuer('2026-12-23', 'ex1|0', 'lena');
t('Schlüssel', eigene === '2026-12-23|ex1|0' && lenas === '2026-12-23|ex1|0|lena');
const alle = [eigene, lenas, markeFuer('2026-12-23', 'ex1|1', 'tom'), markeFuer('2026-12-22', 'ex1|0', null), markeFuer('2026-12-22', 'ex1|0', 'lena')];
t('Tag löschen beim eigenen Sportler trifft nur die eigenen', j(alle.filter(k => istMarkeVon(k, '2026-12-23', null))) === j([eigene]));
t('… und bei Lena nur ihre', j(alle.filter(k => istMarkeVon(k, '2026-12-23', 'lena'))) === j([lenas]));
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
