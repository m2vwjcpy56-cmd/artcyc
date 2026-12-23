// Rechentest für src/lib/vorrat.js — node docs/vorrat-test.mjs
const fach = new Map();
globalThis.caches = {
  open: async () => ({ match: async a => fach.has(a) ? new Response(fach.get(a)) : undefined, put: async (a, r) => { fach.set(a, await r.text()); } }),
  delete: async () => { fach.clear(); return true; },
};
const { leereVorrat, legeInVorrat, liesVorrat } = await import('../src/lib/vorrat.js');
let gut = 0, alle = 0;
const t = (name, ok) => { alle++; if (ok) gut++; else console.log('FALSCH', name); };

t('nichts da: null', await liesVorrat('a', 'session') === null);
await legeInVorrat('a', 'session', [{ id: '1' }]);
t('hin und zurück', (await liesVorrat('a', 'session'))[0].id === '1');
t('ein anderes Konto sieht nichts', await liesVorrat('b', 'session') === null);
t('eine andere Liste auch nicht', await liesVorrat('a', 'exercise') === null);
legeInVorrat('a', 'session', alt => alt && [...alt, { id: '2' }]);
legeInVorrat('a', 'session', alt => alt && [...alt, { id: '3' }]);
t('der Reihe nach, keine Änderung geht verloren', (await liesVorrat('a', 'session')).map(x => x.id).join() === '1,2,3');
await legeInVorrat('b', 'session', alt => alt && [...alt, { id: '9' }]);
t('Gesendetes allein gilt nicht als ganze Liste', await liesVorrat('b', 'session') === null);
await legeInVorrat('a', 'session', []);
t('eine leere Liste ist ein Stand', (await liesVorrat('a', 'session')).length === 0);
await legeInVorrat('b', 'session', [{ id: 'x' }]); await leereVorrat();
t('abgemeldet: für alle leer', await liesVorrat('a', 'session') === null && await liesVorrat('b', 'session') === null);
globalThis.caches = undefined;
t('kein Speicher: kein Fehler', await legeInVorrat('a', 'session', [1]) === null && await liesVorrat('a', 'session') === null);

console.log(`${gut}/${alle}`);
if (gut !== alle) process.exit(1);
