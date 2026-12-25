// Welche Übungen ein Wertungsbogen hat — geprüft in docs/bogenkopie-test.mjs.
//
// Die Abzüge in table1 bis table4 hängen am Listenplatz. Bis 23.12.2026 kam die Liste
// aus dem HEUTIGEN Programm: Wer dort später etwas verschob, verschob die Abzüge aller
// alten Bögen mit. Darum trägt jeder Bogen seine Übungen selbst, in pdf_ref:
//   program_snapshot     die Übungen
//   program_name         der Name dazu, falls das Programm gelöscht wird
//   program_snapshot_at  wann die App sie absichtlich geschrieben hat. Ohne neueren
//                        Zeitpunkt nimmt die Datenbank keine andere Kopie an.

const voll = (x) => Array.isArray(x) && x.length > 0;

/** Die Übungsnummer. Sie steht in `code`; `nr` ist als Zahl der Listenplatz und zählt nur, wenn dort als Text
 *  eine Nummer steht („1103a“). Am iPhone ebenso (`liesKopie`). */
export const uebungsnummer = (e) => String(e?.code || '').trim()
  || (typeof e?.nr === 'string' && /^\d{3,4}[a-z]{0,2}$/i.test(e.nr.trim()) ? e.nr.trim() : '');

/** Die Übungen, die am Bogen selbst stehen, sonst null. */
export const kopieVon = (c) => [c?.program_snapshot, c?.pdf_ref?.program_snapshot].find(voll) || null;

/**
 * Programm, mit dem ein Wettkampf gewertet und angezeigt wird: zuerst seine Kopie, dann
 * das verknüpfte Programm, wenn es Übungen hat, dann die Wertungszeilen des ersten Bogens mit
 * Punkten (jede kann Name, Nummer und Punkte tragen), zuletzt das leere Programm. Name, Kennung
 * und Disziplin kommen weiter vom verknüpften Programm.
 */
export function programForCompetition(c, programMap) {
  if (!c) return null;
  const linked = (c.program_id && programMap && programMap.get(c.program_id)) || null;
  const kopie = kopieVon(c);
  if (kopie) return linked ? { ...linked, exercises: kopie } : { id: null, name: c.program_name || c.pdf_ref?.program_name || null, exercises: kopie };
  if (voll(linked?.exercises)) return linked;
  const src = [c.table1, c.table2, c.table3, c.table4].find(tb => voll(tb) && tb.some(e => e && !e.edge && Number(e.points) > 0));
  // Ohne die Randabzüge am Ende: die sind keine Übung.
  if (src) return { ...(linked || { id: null, name: null }), exercises: src.filter(e => !e?.edge).map(e => ({ name: e && e.name, code: uebungsnummer(e) || undefined, points: Number(e && e.points) || 0 })) };
  return linked;
}

/** Hat das Programm keine Übungen, zeigt der Editor keine Zeilen. Was auf dem Bogen schon steht, bleibt beim Sichern. */
export const mitAltenZeilen = (program, vorher, jetzt) => (voll(program?.exercises) || (jetzt || []).some(e => e && !e.edge) ? jetzt
  : [...(vorher || []).filter(e => !e?.edge), ...(jetzt || [])]);

/** pdf_ref mit neu geschriebener Kopie; alles andere darin bleibt. `alt`: letzter Zeitpunkt. */
export const mitKopie = (ref, program, alt = ref?.program_snapshot_at) => ({
  ...ref,
  program_snapshot: program.exercises,
  program_name: program.name || ref?.program_name || null,
  // Immer später als der letzte, auch wenn eine der Uhren falsch geht.
  program_snapshot_at: new Date(Math.max(Date.now(), (Date.parse(alt) || 0) + 1000)).toISOString(),
});

const nr = (e) => String(e?.code || '').trim().toLowerCase();
const kennwort = (e) => nr(e) || String(e?.name || '').trim().toLowerCase();

/** Dieselbe Übung? Ohne Übungsnummer entscheidet der Name, wie am iPhone. */
export const gleicheUebung = (a, b) => kennwort(a) === kennwort(b);

/** Gleiche Übungsnummern und Punkte in gleicher Reihenfolge? Namen zählen nicht. */
export const gleicheUebungen = (a, b) => (a || []).length === (b || []).length
  && (a || []).every((e, i) => nr(e) === nr(b[i]) && Math.abs(Number(e?.points || 0) - Number(b[i]?.points || 0)) < 0.005);

/**
 * Neuen Stand übernehmen: Aus welcher Zeile kommen die Abzüge jeder Übung? Sie gehen mit
 * ihrer Übung mit. Wurde nur die Nummer berichtigt, bleiben sie am Platz.
 * @returns je neue Übung der alte Platz oder -1
 */
export function alterPlatz(alt, neu) {
  const frei = new Set((alt || []).keys());
  const ziel = neu.map(() => -1);
  const setze = (passt) => neu.forEach((e, i) => {
    if (ziel[i] >= 0) return;
    const j = [...frei].find(k => passt(e, i, k));
    if (j !== undefined) { ziel[i] = j; frei.delete(j); }
  });
  setze((e, i, k) => k === i && gleicheUebung(alt[k], e));
  setze((e, i, k) => kennwort(e) && gleicheUebung(alt[k], e));
  setze((e, i, k) => k === i);
  return ziel;
}

/** Was zusammengehört: die Zeilen, ihre Übungen und wie gerechnet wird. */
export const WERTUNG = ['program_id', 'table1', 'table2', 'table3', 'table4', 'kampfgerichte', 'abzug_gesamt',
  't1_schwierigkeit', 't2_schwierigkeit', 'pdf_ref'];

/**
 * Was geht hinaus? Geschickt werden sonst nur geänderte Felder (`row`). Steht am Server
 * inzwischen eine andere Kopie als die, zu der die Zeilen von hier gehören, geht die ganze
 * Wertung mit (`bogen`) — sonst hingen die Abzüge an fremden Übungen.
 */
export function alsPaar(server, { row, bogen }) {
  const eigene = kopieVon(bogen);
  if (!eigene || !server?.pdf_ref || gleicheUebungen(eigene, kopieVon(server))) return row;
  const ref = { ...server.pdf_ref, ...bogen.pdf_ref }, dort = server.pdf_ref.program_snapshot_at;
  return { ...bogen, ...row, pdf_ref: (bogen.pdf_ref.program_snapshot_at || '') > (dort || '') ? ref
    : mitKopie(ref, { exercises: eigene, name: ref.program_name }, dort) };
}

const ohneRand = (tab) => (tab || []).filter(z => z && !z.edge);
const beschrieben = (z) => z.included === false || ['cross', 'wave', 'bar', 'circle', 'schwPct', 'taktischePunkte'].some(k => Number(z[k]) > 0);

/**
 * Bis 23.12.2026 ordnete der Editor die Zeilen beim Öffnen auf das HEUTIGE Programm um: nach
 * Kennung, wenn alle eine tragen, sonst nach Platz; was zu viel war, fiel weg. Das hier legt sie
 * zurück auf die Kopie. Genauso macht es 20261223_bogen_kopie_riegel.sql in der Datenbank.
 *
 * @param war  Zeilen des gesicherten Bogens    @param kam  Zeilen aus der alten Fassung
 * @returns null, wenn etwas an einer Übung steht, die der Bogen nicht hat
 */
export function zurKopie(kopie, heute, war, kam) {
  const alt = ohneRand(war), neu = ohneRand(kam), uebrig = new Set(neu);
  const anker = Array.from({ length: Math.max(kopie.length, alt.length) }, (_, i) => (alt[i] ? alt[i].exerciseId : kopie[i].id));
  const nachKennung = heute.every(e => e?.id) && anker.every(Boolean);
  const zeilen = anker.map((id, i) => {
    const z = nachKennung ? neu.find(x => x.exerciseId === id) : neu[i];
    uebrig.delete(z);
    return { ...(z || alt[i]), exerciseId: kopie[i]?.id };
  });
  return [...uebrig].some(beschrieben) ? null : [...zeilen, ...(kam || []).filter(z => z?.edge)];
}
