// Wessen Daten gehören in meine Listen? — geprüft in docs/sichtbar-test.mjs
//
// Die Regeln der Datenbank sind weiter als die App: Ein Trainer darf Übungen im Konto seiner
// Sportler lesen, die Verwaltung liest alles, und eine Übung ohne Besitzer liest jeder. Angezeigt
// wird nur, was man selbst angelegt hat oder wen man betreut.

/**
 * Die Sportler der Auswahl: das eigene Profil zuerst, dann selbst Angelegte und Betreute, dann die
 * Teams, in denen man selbst Mitglied ist. Für die Verwaltung gilt dieselbe Regel, fremde Konten
 * erreicht sie über die Einstellungen.
 */
export function sichtbareSportler(sportler, trainerZeilen, teamZeilen, ich) {
  const alle = sportler || [], eigen = alle.find(a => a.auth_user_id === ich);
  const betreut = new Set((trainerZeilen || []).filter(z => z.coach_id === ich).map(z => z.athlete_id));
  const liste = new Set(eigen ? [eigen] : []);
  alle.forEach(a => { if (a.created_by_coach_id === ich || betreut.has(a.id)) liste.add(a); });
  if (eigen) (teamZeilen || []).filter(z => z.athlete_id === eigen.id).forEach(z => {
    const team = alle.find(a => a.id === z.team_id && a.type === 'team');
    if (team) liste.add(team);
  });
  return [...liste];
}

/**
 * Gehört ein gelöschter Eintrag in meinen Papierkorb? Übungen und Programme nur aus dem eigenen
 * Konto: Fremde ließen sich nicht zurückholen. Alles andere, wenn der Sportler in der Auswahl steht,
 * auch ein Team, in dem man selbst Mitglied ist: Dessen Trainings, Wettkämpfe und Feedback darf jedes
 * Mitglied zurückholen. Ziele und Block-Läufe gibt die Datenbank nur dem zurück, der den Sportler
 * verwaltet (`verwaltet`, siehe darfZiele), einen Lauf am ersten Tag auch dem, der ihn eingetragen hat.
 * Feedback außerdem, wenn man es selbst geschrieben hat (Leitung einer Gruppe).
 * Dieselbe Regel auf dem iPhone: `fetchTrash` in AppData.swift.
 */
export function meinPapierkorb(tabelle, zeile, ich, sportlerIds, verwaltet) {
  if (tabelle === 'exercises' || tabelle === 'programs') return zeile.owner_id === ich;
  if (tabelle === 'goals' || tabelle === 'block_runs') {
    return sportlerIds.has(zeile.athlete_id) && (verwaltet.has(zeile.athlete_id)
      || (tabelle === 'block_runs' && zeile.created_by === ich && Date.parse(zeile.created_at) > Date.now() - 24 * 3600 * 1000));
  }
  return sportlerIds.has(zeile.athlete_id) || (tabelle === 'feedback_entries' && zeile.created_by === ich);
}
