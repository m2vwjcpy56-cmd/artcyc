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

/** Die Übungen, die am Bogen selbst stehen, sonst null. */
export const kopieVon = (c) => [c?.program_snapshot, c?.pdf_ref?.program_snapshot].find(voll) || null;

/**
 * Programm, mit dem ein Wettkampf gewertet und angezeigt wird: zuerst seine Kopie, dann
 * das verknüpfte Programm, dann die Wertungszeilen (jede kann Name, Nummer und Punkte
 * tragen). Name und Kennung kommen weiter vom verknüpften Programm.
 */
export function programForCompetition(c, programMap) {
  if (!c) return null;
  const linked = (c.program_id && programMap && programMap.get(c.program_id)) || null;
  const kopie = kopieVon(c);
  if (kopie) return linked ? { ...linked, exercises: kopie } : { id: null, name: c.program_name || c.pdf_ref?.program_name || null, exercises: kopie };
  if (voll(linked?.exercises)) return linked;
  const src = [c.table1, c.table2].find(tb => voll(tb) && tb.some(e => e && Number(e.points) > 0));
  // Ohne die Randabzüge am Ende: die sind keine Übung.
  if (src) return { id: null, name: linked?.name || null, exercises: src.filter(e => !e?.edge).map(e => ({ name: e && e.name, code: (e && (e.code || e.nr)) || undefined, points: Number(e && e.points) || 0 })) };
  return linked;
}

/** pdf_ref mit neu geschriebener Kopie; alles andere darin bleibt. `alt`: letzter Zeitpunkt. */
export const mitKopie = (ref, program, alt = ref?.program_snapshot_at) => ({
  ...ref,
  program_snapshot: program.exercises,
  program_name: program.name || ref?.program_name || null,
  // Immer später als der letzte, auch wenn eine der Uhren falsch geht.
  program_snapshot_at: new Date(Math.max(Date.now(), (Date.parse(alt) || 0) + 1000)).toISOString(),
});

const nr = (e) => String(e?.code || '').trim().toLowerCase();

/** Gleiche Übungsnummern und Punkte in gleicher Reihenfolge? Namen zählen nicht. */
export const gleicheUebungen = (a, b) => (a || []).length === (b || []).length
  && (a || []).every((e, i) => nr(e) === nr(b[i]) && Math.abs(Number(e?.points || 0) - Number(b[i]?.points || 0)) < 0.005);

/**
 * Neuen Stand übernehmen: Aus welcher Zeile kommen die Abzüge jeder Übung? Sie gehen mit
 * ihrer Übungsnummer mit. Wurde nur die Nummer berichtigt, bleiben sie am Platz.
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
  setze((e, i, k) => k === i && nr(alt[k]) === nr(e));
  setze((e, i, k) => nr(e) && nr(alt[k]) === nr(e));
  setze((e, i, k) => k === i);
  return ziel;
}
