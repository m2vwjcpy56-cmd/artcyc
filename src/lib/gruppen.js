// Gruppen: welche sind meine? — geprüft in docs/gruppen-test.mjs.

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
