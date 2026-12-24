// Gruppen: welche sind meine, und wie heißen die Mitglieder? — geprüft in docs/gruppen-test.mjs.

/**
 * Nur Gruppen, die ich gegründet habe oder in denen ich Mitglied bin, mit meinem Konto oder über
 * mein Sportlerprofil. Einem Admin gibt die Datenbank alle heraus; sie standen bis 23.12.2026
 * unter „Meine Gruppen“, als Reiter und zur Wahl beim Feedback.
 *
 * @param profile  Sportlerprofile; es zählen die mit meinem Konto (`auth_user_id`)
 */
export function meineGruppen(gruppen, mitglieder, ich, profile = []) {
  if (!ich) return gruppen || [];   // Demo: kein Konto, nur Beispieldaten
  const meineProfile = new Set((profile || []).filter(a => a.auth_user_id === ich).map(a => a.id));
  const dabei = new Set((mitglieder || [])
    .filter(m => m.user_id === ich || meineProfile.has(m.athlete_id)).map(m => m.group_id));
  return (gruppen || []).filter(g => g.created_by === ich || dabei.has(g.id));
}

/** Der jüngste Tag einer Liste, egal wie sie sortiert ist: ein Eintrag ohne Datum steht oft vorn. */
export const juengsterTag = (liste, tag) => (liste || []).reduce((a, e) => { const d = tag(e); return d && (!a || d > a) ? d : a; }, null);

/**
 * Die Mitglieder, wie die Datenbank sie der Leitung nennt: { athlete_id, vorname, nachname }.
 *
 * `ohneNachname` sind die, bei denen er nachgetragen werden darf, mit derselben Bedingung wie in
 * `set_member_last_name`. Auch wer gar keinen Namen hat, gehört dazu. Wer den vollen Namen in
 * einem Feld stehen hat (so kamen die importierten Sportler an), fällt nicht auf.
 *
 * @returns {{namen:Object<string,string>, ohneNachname:Set<string>}}
 */
export function namenAusZeilen(zeilen) {
  const namen = {}, ohneNachname = new Set();
  for (const { athlete_id: id, vorname, nachname } of (zeilen || [])) {
    if (!id) continue;
    const n = [vorname, nachname].filter(Boolean).join(' ').trim();
    if (n) namen[id] = n;
    if (!(nachname || '').trim() && !(vorname || '').includes(' ')) ohneNachname.add(id);
  }
  return { namen, ohneNachname };
}
