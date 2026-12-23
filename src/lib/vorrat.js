// Vorrat für die Halle: was zuletzt vom Server kam, je Konto. Gezeigt wird er nur, bis
// der Server antwortet; beim Abmelden ist er weg. Gegenstück: saveCache in AppData.swift.
//
// Nicht im localStorage: der fasst 5 MB, und voll wäre er für die Warteschlange.

const NAME = 'artcyc-vorrat-v1';
const adresse = (konto, was) => '/vorrat/' + konto + '/' + was;

// Der Reihe nach, sonst überholte ein alter Stand den neuen. Kein Speicher
// (privater Modus): dann gibt es eben keinen Vorrat.
let kette = Promise.resolve();
const nacheinander = (tun) => (kette = kette.then(tun).catch(() => null));

const lies = async (konto, was) => (await (await caches.open(NAME)).match(adresse(konto, was)))?.json() ?? null;

export const liesVorrat = (konto, was) => nacheinander(() => lies(konto, was));

/** @param neu der Stand, oder (alter Stand) => Stand; null lässt ihn, wie er ist */
export const legeInVorrat = (konto, was, neu) => nacheinander(async () => {
  const stand = typeof neu === 'function' ? neu(await lies(konto, was)) : neu;
  if (stand) await (await caches.open(NAME)).put(adresse(konto, was), new Response(JSON.stringify(stand)));
});

export const leereVorrat = () => nacheinander(() => caches.delete(NAME));
