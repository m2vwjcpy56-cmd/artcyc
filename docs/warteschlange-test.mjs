// node docs/warteschlange-test.mjs — nachsenden ohne Verlust, ohne Browser.
import { abarbeiten, allein, einblenden, einreihen, mitZeitgrenze, schluessel } from '../src/lib/warteschlange.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
console.warn = () => {};
const op = (id, v = 1, action = 'upsert', entity = 'session') => ({ entity, action, row: { id, v } });
let liste = []; const lies = () => JSON.parse(JSON.stringify(liste)), schreib = l => { liste = l; };
const NETZ = new TypeError('Failed to fetch'), NEIN = { code: '42501', message: 'RLS' };
const lauf = (sende, darf) => abarbeiten({ lies, schreib, sende, darf });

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
t('Abgelehntes hält den Rest nicht auf', await lauf(async o => { raus.push(o.row.id); return o.row.id === 'a' ? NEIN : null; }) === 2 && liste.map(o => o.row.id).join() === 'a' && raus.join() === 'a,b,c');
liste = [op('a'), op('b')]; raus = [];
await lauf(async o => { raus.push(o.row.id); throw NETZ; });
t('kein Netz: nach dem ersten Versuch Schluss, nichts weg', raus.join() === 'a' && liste.length === 2);
liste = [op('a'), op('b')]; let konto = true;
await lauf(async () => { konto = false; }, () => konto);
t('Kontowechsel mittendrin: nur das Erste', liste.map(o => o.row.id).join() === 'b');
liste = [op('a')]; let mal = 0;
await abarbeiten({ lies, schreib: () => {}, sende: async () => { mal++; } });
t('Speicher gesperrt: keine Endlosschleife', mal === 1);
liste = []; t('leer', await lauf(async () => { throw 1; }) === 0);

t('je Zeile nur der letzte Stand', einreihen([op('a', 1), op('b')], [op('a', 2)]).map(o => o.row.id + o.row.v).join() === 'a2,b1');
t('gleiche Kennung, andere Art: getrennt', einreihen([op('a')], [op('a', 1, 'upsert', 'program')]).length === 2);
t('Löschen ersetzt Anlegen', einreihen([op('a')], [op('a', 1, 'delete')])[0].action === 'delete');
t('Schlüssel', schluessel(op('a')) === 'session:a');

const server = [{ id: 'x', v: 0, name: 'S' }, { id: 'y', v: 0 }];
const e = einblenden(server, [op('neu'), op('x', 5), op('y', 1, 'delete'), op('p', 1, 'upsert', 'program')], 'session');
t('einblenden: neu, geändert, gelöscht, fremde Art', JSON.stringify(e) === JSON.stringify([{ id: 'x', v: 5, name: 'S' }, { id: 'neu', v: 1 }]));
t('Serverstand bleibt unberührt', server[0].v === 0 && einblenden(null, [], 'session').length === 0);

const z = await mitZeitgrenze(new Promise(() => {}), 20);
t('hängende Anfrage gilt als kein Netz', z.error && !z.error.code);
t('schnelle Antwort bleibt', (await mitZeitgrenze(Promise.resolve({ error: null, data: 1 }), 20)).data === 1);

Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true });
let frei; const erster = allein(() => new Promise(r => { frei = () => r(7); }));
t('zweiter Durchgang wartet nicht, er lässt es', await allein(async () => 9) === 0);
frei(); t('erster läuft zu Ende', await erster === 7);
t('danach wieder frei', await allein(async () => 9) === 9);
await allein(async () => { throw new Error('x'); }).catch(() => {});
t('nach einem Fehler wieder frei', await allein(async () => 9) === 9);
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
