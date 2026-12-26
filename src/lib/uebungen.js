// Welche Übung gehört zu welchem Sportler? EINE Regel für Auswahl, Suche nach der Nummer,
// Trainingsplan und Anlegen, genauso am iPhone.
//
// `wer` = { id, konto, ich }
//   id     der Sportler (leer: niemand gewählt)
//   konto  sein eigenes Konto; leer, wenn er keins hat oder ein Team ist
//   ich    das angemeldete Konto
//
// Hat der Sportler ein Konto, zählen nur Übungen dieses Kontos: Nur die sieht er selbst.
// Bis 24.12.2026 bekam er beim Trainer dessen Übungen angeboten, seine Trainings hingen
// daran, und bei ihm zu Hause fehlten sie.

const klein = (s) => String(s || '').trim().toLowerCase();
const aktiv = (e) => e.active !== false && !e.deleted_at;

export function gehoertZu(e, { id, konto, ich }) {
  if (e.athlete_id && e.athlete_id !== id) return false;
  // Ohne Besitzer: hier angelegt und noch nicht gesendet, oder sie gehört allen.
  if (konto) return (e.owner_id || ich) === konto;
  return !ich || !e.owner_id || e.owner_id === ich;
}

/** Sportler mit eigenem Konto, das nicht meins ist. In dieses Konto schreibt nur er selbst;
 *  eine fehlende Übung legt dort die Datenbank an (uebung_fuer_sportler). */
export const fremdesKonto = ({ konto, ich }) => !!konto && konto !== ich;

/** Zur Wahl für diesen Sportler: seine eigenen, dazu die des Kontos, zu denen er keine
 *  eigene aktive hat. Nach Nummer entdoppelt. Archivierte sind dabei. */
export function uebungenFuer(exercises, wer) {
  const alle = (exercises || []).filter(e => gehoertZu(e, wer));
  const seine = alle.filter(e => e.athlete_id);
  const belegt = new Set(seine.filter(aktiv).map(e => klein(e.uci_code)).filter(Boolean));
  return [...seine, ...alle.filter(e => !e.athlete_id && !belegt.has(klein(e.uci_code)))];
}

/** Seine Übung, die dasselbe meint wie `gemeint`: gleiche Nummer, ohne Nummer gleiche
 *  Grundübung, sonst gleicher Name. Nie die eines anderen. Seine schlägt die des Kontos. */
export function seineUebung(exercises, gemeint, wer, archiviert = false) {
  const feld = ['uci_code', 'base_code', 'name'].find(f => klein(gemeint[f]));
  if (!feld) return null;
  const treffer = (exercises || []).filter(e => aktiv(e) !== archiviert && !e.deleted_at
    && klein(e[feld]) === klein(gemeint[feld]) && gehoertZu(e, wer));
  const seine = treffer.filter(e => e.athlete_id), wahl = seine.length ? seine : treffer;
  return wahl.find(e => e.id === gemeint.id) || wahl[0] || null;
}

/** Seine archivierte mit derselben Nummer, ohne Nummer mit derselben Grundübung: Wer sie noch
 *  einmal wählt, bekommt sie wieder, statt eine zweite daneben. Bis 24.12.2026 blieben die alten
 *  Trainings sonst bei der archivierten. Steht dort schon eine aktive, bleibt sie archiviert. */
export function archivierteZu(exercises, gemeint, wer) {
  const feld = ['uci_code', 'base_code'].find(f => klein(gemeint[f]));
  const alt = feld && seineUebung(exercises, gemeint, wer, true);
  return alt && !exercises.some(e => aktiv(e) && klein(e[feld]) === klein(gemeint[feld])
    && (e.athlete_id || null) === (alt.athlete_id || null) && gehoertZu(e, wer)) ? alt : null;
}

/** Seine aktive Übung mit dieser Nummer. */
export const mitNummer = (exercises, code, wer) => (klein(code) ? seineUebung(exercises, { uci_code: code }, wer) : null);

/**
 * Welche Übung meint eine Planzeile bei DIESEM Sportler? Ein Trainer fährt denselben Plan mit
 * mehreren, die Zeile zeigt aber auf die Übung dessen, für den er sie angelegt hat. Hat der
 * Sportler keine, kommt null: Dann legt sie der erste Tipp an, nie das Anzeigen.
 */
export function planUebung(exercises, id, wer) {
  const gemeint = (exercises || []).find(e => e.id === id);
  return gemeint ? seineUebung(exercises, gemeint, wer) : null;
}

/** Er hat selbst keine, trainierte aber an denen mehrerer Konten: Alle mit derselben Nummer zählen bei
 *  einer davon, sonst stünde sie doppelt da. Ohne Nummer jede für sich. (Am iPhone: eineFuerAlle) */
const eineFuerAlle = (exercises, da, trainiert) => {
  const gleiche = klein(da.uci_code) ? exercises.filter(e => trainiert.has(e.id) && klein(e.uci_code) === klein(da.uci_code)) : [];
  return gleiche.find(aktiv) || gleiche[0] || da;
};
/** Bei welcher Übung zählt ein Training dieses Sportlers? Bei SEINER mit derselben Nummer, auch wenn
 *  es an der eines anderen Kontos hängt. Hat er keine, bei der trainierten. */
const zaehltBei = (exercises, id, wer, trainiert) => {
  const da = (exercises || []).find(e => e.id === id);
  return da && wer.id ? seineUebung(exercises, da, wer) || seineUebung(exercises, da, wer, true) || eineFuerAlle(exercises, da, trainiert) : da;
};

/** Karte „Erfolgsquote“: die trainierten Übungen mit ihren Trainings, die mit den meisten Versuchen zuerst. */
export function trainierteUebungen(exercises, sessions, wer) {
  const seine = new Map(), trainiert = new Set((sessions || []).map(s => s.exerciseId));
  for (const s of sessions || []) {
    const ex = zaehltBei(exercises, s.exerciseId, wer, trainiert);
    if (!ex) continue;
    const z = seine.get(ex.id) || { ex, attempts: 0, trainings: [] };
    z.attempts += (s.entries || []).length; z.trainings.push(s);
    seine.set(ex.id, z);
  }
  return [...seine.values()].filter(x => x.attempts > 0)
    .sort((a, b) => b.attempts - a.attempts || String(a.ex.name).localeCompare(String(b.ex.name)));
}

/** Ganze Kalendertage bis heute: Um halb eins nachts ist gestern ein Tag her. */
const tageHer = (tag, jetzt) => {
  const d = new Date(jetzt), [j, m, t] = String(tag).slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(j, m - 1, t)) / 864e5);
};

/**
 * Karte „Lange nicht trainiert“: Was er ab `ab` Tagen nicht mehr gemacht hat, das Älteste zuerst.
 * Jedes Training zählt bei SEINER Übung mit derselben Nummer, auch wenn es an der eines anderen
 * Kontos hängt: Sonst stünde da, was er gestern gemacht hat. Hat er keine, steht die trainierte
 * da; hat er sie archiviert, keine. Genauso am iPhone (neglectedExercises).
 */
export function langeNichtTrainiert(exercises, sessions, wer, jetzt = Date.now(), ab = 14) {
  const letzter = new Map();
  for (const s of sessions || []) if (s.exerciseId && s.date > (letzter.get(s.exerciseId) || '')) letzter.set(s.exerciseId, s.date);
  const seine = new Map();
  for (const [id, tag] of letzter) {
    const ex = zaehltBei(exercises, id, wer, letzter);
    if (ex && aktiv(ex) && tag > (seine.get(ex.id)?.tag || '')) seine.set(ex.id, { ex, tag });
  }
  return [...seine.values()].map(({ ex, tag }) => ({ ex, days: tageHer(tag, jetzt) }))
    .filter(x => x.days >= ab).sort((a, b) => b.days - a.days);
}

/**
 * Die Übungsliste beim Erfassen: „Heute“, „Zuletzt verwendet“ (die nächsten sechs) und der Rest von A bis Z.
 * Jede Übung steht genau einmal da. Trainings aus einem Block zählen nicht, sonst füllte ein einziger Block
 * die ganze Liste. Wer an der gleichen Nummer eines anderen Kontos trainiert hat, bei dem zählt es bei SEINER.
 * Eine angefangene Übung steht in ihrem Abschnitt oben; heute gesichert ist sie damit noch nicht.
 *
 * @param uebungen  zur Wahl für diesen Sportler, nur aktive
 * @param alle      alle Übungen in Sicht (für Trainings an der eines anderen Kontos)
 * @param entwuerfe offene Übungs-Entwürfe { zielId, datum, geaendert }
 * @returns { heute, zuletzt, rest, zeilen } mit Zeilen { ex, tag, heute (Versuche), offen }; `zeilen` sind alle,
 *          das zuletzt Benutzte zuerst, für die Suche
 */
export function erfassenListe(uebungen, alle, sessions, wer, { entwuerfe = [], heute, name = (e) => e.name, hoechstens = 6 } = {}) {
  const zeile = new Map((uebungen || []).map(ex => [ex.id, { ex, tag: '', zeit: 0, platz: Infinity, heute: 0, offen: false }]));
  const ziel = new Map();
  const bei = (id) => {
    if (!ziel.has(id)) {
      const da = !zeile.has(id) && (alle || []).find(e => e.id === id);
      ziel.set(id, zeile.get(da ? seineUebung(uebungen, da, wer)?.id : id) || null);
    }
    return ziel.get(id);
  };
  (sessions || []).forEach((s, platz) => {
    const z = s.exerciseId && s.date && !s.blockRunId && bei(s.exerciseId);
    if (!z) return;
    if (s.date === heute) z.heute += (s.entries || []).length;
    // Ohne Zeitstempel ist es hier erfasst und noch nicht am Server, also neuer als alles andere.
    const zeit = Date.parse(s.created || '') || 8.64e15 + platz;
    if (s.date > z.tag || (s.date === z.tag && (zeit > z.zeit || (zeit === z.zeit && platz < z.platz)))) Object.assign(z, { tag: s.date, zeit, platz });
  });
  const heuteDran = new Set([...zeile.values()].filter(z => z.tag && z.tag === heute).map(z => z.ex.id));
  // Heute gemacht und danach eine für morgen eingetragen: Auch die steht unter „Heute“.
  for (const z of zeile.values()) if (z.heute > 0) heuteDran.add(z.ex.id);
  for (const e of entwuerfe) {
    const z = zeile.get(e.zielId);
    if (!z) continue;
    z.offen = true;
    if ((e.datum || '') >= z.tag) Object.assign(z, { tag: e.datum || z.tag, zeit: Math.max(z.zeit, (e.geaendert || 0) * 1000) });
  }
  const nachName = (a, b) => String(name(a.ex)).localeCompare(String(name(b.ex)), 'de');
  const zeilen = [...zeile.values()].sort((a, b) => b.tag.localeCompare(a.tag) || b.zeit - a.zeit
    || (a.platz === b.platz ? 0 : a.platz - b.platz) || nachName(a, b));
  const oben = zeilen.filter(z => z.offen).concat(zeilen.filter(z => !z.offen));
  const benutzt = oben.filter(z => z.tag && !heuteDran.has(z.ex.id));
  const zuletzt = benutzt.slice(0, hoechstens), da = new Set(zuletzt);
  return { heute: oben.filter(z => heuteDran.has(z.ex.id)), zuletzt, zeilen,
    rest: zeilen.filter(z => !heuteDran.has(z.ex.id) && !da.has(z)).sort((a, b) => b.offen - a.offen || nachName(a, b)) };
}

/** Treffer im Reglement, die er noch nicht hat: die eigene Disziplin zuerst, höchstens zwanzig. Je Disziplin
 *  stehen die vorn, deren Name oder Nummer mit dem ersten Suchwort anfängt, wie am iPhone (uciMatches). */
export function reglementTreffer(katalog, passt, belegt, disziplin, hoechstens = 20, suche = '') {
  const wort = klein(suche).split(/\s+/)[0];
  const rang = (u) => (u.d === disziplin ? '' : String(u.d || '?')) + (wort && (klein(u.n).startsWith(wort) || klein(u.c).startsWith(wort)) ? 0 : 1);
  return (katalog || []).filter(u => !belegt.has(klein(u.c)) && passt(u))
    .map(u => [rang(u), u]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).slice(0, hoechstens).map(x => x[1]);
}

/** Das Suchwort, wie es im Satz steht: ohne Leerraum am Rand, ab 40 Zeichen gekürzt. */
export const suchwortKurz = (q, hoechstens = 40) => {
  const z = [...String(q || '').trim()];
  return z.length > hoechstens ? z.slice(0, hoechstens).join('').trimEnd() + '…' : z.join('');
};

const namensKern = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/[\s.\-‐‑–]+/g, '');

/**
 * Eine Übung ohne Nummer: Gibt es ihren Namen schon? Groß und klein, Leerraum, Punkte und
 * Bindestriche zählen nicht. Nur ein Hinweis, zusammengelegt wird nie von allein. Genauso am
 * iPhone (nameSchonDa).
 *
 * @param war       beim Ändern der bisherige Name: Geprüft wird nur ein neuer
 * @param reglement Zeilen { c, d, n }; steht der Name in mehreren Disziplinen, gilt `disziplin`
 * @returns { ex } seine Übung (auch archiviert, aktive zuerst), sonst { uci } oder null
 */
export function nameSchonDa(exercises, ex, wer, { war = null, reglement = [], disziplin = null } = {}) {
  const kern = namensKern(ex.name);
  if (!kern || klein(ex.uci_code) || klein(ex.base_code) || namensKern(war) === kern) return null;
  const seine = (exercises || []).filter(e => e.id !== ex.id && !e.deleted_at && namensKern(e.name) === kern && gehoertZu(e, wer));
  if (seine.length) return { ex: seine.find(aktiv) || seine[0] };
  const treffer = reglement.filter(u => namensKern(u.n) === kern);
  return treffer.length ? { uci: treffer.find(u => u.d === (disziplin || '1er')) || treffer[0] } : null;
}

/** Aus dem Formular: Nur was seit dem Öffnen geändert wurde, kommt auf den jetzigen Stand.
 *  Bis 24.12.2026 ging die beim Öffnen gelesene Übung ganz zurück und nahm mit, was ein
 *  anderes Gerät inzwischen geändert hatte. */
export const mitAenderungen = (jetzt, beimOeffnen, formular) => ({ ...jetzt,
  ...Object.fromEntries(Object.entries(formular).filter(([k, v]) => (v ?? null) !== (beimOeffnen[k] ?? null))) });

/** Die Felder zu zwei oder drei Kategorien. Bei zwei bleiben Name und Reihenfolge der dritten
 *  stehen, wie sie waren: Wer zurückstellt, hat sie wieder. Ein leerer Name geht nie hinaus. */
export const kategorien = ({ modus, name, reihe }, alt, vorgabe) => ({
  category_mode: modus,
  third_label: (modus === 3 && ((name || '').trim() || alt?.third_label || vorgabe)) || alt?.third_label || null,
  category_order: (modus === 3 ? reihe : alt?.category_order) || null,
});

/** Was der KI-Coach an einer Übung ändern darf: nie Nummer, Besitzer oder Sportler, und bei einer
 *  Übung aus dem Reglement auch nicht den Namen. Eine dritte Kategorie bekommt immer einen Namen. */
export function chatUebung(felder, alt, vorgabe) {
  const darf = ['category_mode', 'third_label', 'success_label', 'fail_label', 'has_rope_variant', 'default_series', 'target_rate', 'active',
    ...(alt.uci_code || !(felder?.name || '').trim() ? [] : ['name'])];
  const f = Object.fromEntries(darf.filter(k => felder?.[k] !== undefined).map(k => [k, felder[k]]));
  return 'category_mode' in f
    ? { ...f, ...kategorien({ modus: Number(f.category_mode) === 3 ? 3 : 2, name: f.third_label, reihe: alt.category_order }, alt, vorgabe) } : f;
}
