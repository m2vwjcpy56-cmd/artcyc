import { tagISO } from './datum.js';
// =============================================================
// DEMO-BACKEND — nur für die lokale Entwicklung (`npm run dev`, /web?demo)
// =============================================================
// Ersetzt den Supabase-Client durch einen Speicher im Browser, damit sich jede
// Ansicht ohne Login und ohne echte Datenbank durchklicken lässt — der App-Code
// läuft dabei UNVERÄNDERT (Laden, Speichern, Outbox, RPCs).
//
// Sicherheit:
//  • Wird nur geladen, wenn `import.meta.env.DEV` wahr ist (siehe supabase.js) —
//    im Produktions-Build fällt der Zweig samt Import weg.
//  • Im Demo-Modus gehen KEINE Anfragen an die echte Datenbank: Auth, Tabellen und
//    RPCs laufen hier; Fehlerberichte, Feedback-Mails und der KI-Chat werden
//    abgefangen. Nur `parse-maute` (liest eine Datei, speichert nichts) darf raus,
//    damit sich der .xls-Import testen lässt.
//
// Start:   http://localhost:5173/web?demo          (Daten bleiben über Reloads)
// Neu:     http://localhost:5173/web?demo=reset    (frische Beispieldaten)
//
// Dieses Modul hat bewusst KEINE Seiteneffekte beim Import.

const DB_KEY = 'artcyc:demo-db:v5';   // v5: zwei Ziele an einer Übung (mit und
                                      // ohne Seil). Ohne den Sprung greift der
                                      // alte Bestand im Browser weiter.
const FLAG_KEY = 'artcyc:demo';

export const DEMO_USER = { id: 'dddddddd-0000-4000-8000-000000000001', email: 'demo@artcyc.local' };
const ME = DEMO_USER.id;
const OTHER_COACH = 'dddddddd-0000-4000-8000-000000000002';

export function demoRequested() {
  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.has('demo')) {
      sessionStorage.setItem(FLAG_KEY, '1');
      if (sp.get('demo') === 'reset') localStorage.removeItem(DB_KEY);
      return true;
    }
    return sessionStorage.getItem(FLAG_KEY) === '1';
  } catch { return false; }
}

// ---- Beispieldaten ------------------------------------------------------

function rng(seed) {   // deterministisch, damit Tests reproduzierbar sind
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function isoDaysAgo(n) {
  const d = new Date(); d.setDate(d.getDate() - n);
  return tagISO(d);
}
function uuid() {
  return (crypto && crypto.randomUUID) ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => ((Math.random() * 16) | 0).toString(16));
}
function code6() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = ''; for (let i = 0; i < 6; i++) s += a[(Math.random() * a.length) | 0];
  return s;
}

function seed() {
  const now = new Date().toISOString();
  const athletes = [
    { id: 'a0000000-0000-4000-8000-000000000001', name: 'Ruben', last_name: 'Geyer', type: 'athlete', discipline: '1er Kunstrad',
      notes: 'RKV Denkendorf', email: DEMO_USER.email, auth_user_id: ME, created_by_coach_id: null, claim_code: null,
      claim_code_used_at: null, join_code: null, created_at: '2024-01-01T10:00:00Z' },
    { id: 'a0000000-0000-4000-8000-000000000002', name: 'Lena', last_name: 'Maier', type: 'athlete', discipline: '1er Kunstrad',
      notes: 'RKV Denkendorf', email: null, auth_user_id: null, created_by_coach_id: ME, claim_code: '7F3K9Q',
      claim_code_used_at: null, join_code: null, created_at: '2024-02-01T10:00:00Z' },
    { id: 'a0000000-0000-4000-8000-000000000003', name: '2er Team Reudern', last_name: null, type: 'team', discipline: '2er',
      notes: 'RKV Denkendorf', email: null, auth_user_id: null, created_by_coach_id: ME, claim_code: null,
      claim_code_used_at: null, join_code: 'RVR42X', created_at: '2024-03-01T10:00:00Z' },
  ];
  const [A1, A2, T1] = athletes.map(a => a.id);
  // Feste Gruppen-IDs: die Rückmeldungen unten verweisen darauf.
  const G1 = 'a0000000-0000-4000-8000-000000000001';
  const G2 = 'a0000000-0000-4000-8000-000000000002';
  const ex = (id, name, code, points, extra = {}) => ({
    id, owner_id: ME, name, uci_code: code, uci_disc: '1er', points, active: true, category_mode: 2,
    third_label: null, success_label: null, fail_label: null, category_order: null,
    default_series: 10, target_rate: null,
    has_rope_variant: false, created_at: '2024-01-02T10:00:00Z', deleted_at: null, ...extra,
  });
  const exercises = [
    ex('e0000000-0000-4000-8000-000000000001', 'Maute-Sprung', '1186a', 7.3,
      { category_mode: 3, third_label: 'Getroffen', success_label: 'Geklappt', fail_label: 'Gefährlich', has_rope_variant: true }),
    ex('e0000000-0000-4000-8000-000000000002', 'Lenkerstand', '1124c', 8.8),
    ex('e0000000-0000-4000-8000-000000000003', 'Steiger rw.', '1237a', 4.4),
    ex('e0000000-0000-4000-8000-000000000004', 'Kopfstand HR.', '1121a', 4.4),
    ex('e0000000-0000-4000-8000-000000000005', 'Sattelstand HR.', '1103a', 5.7),
    ex('e0000000-0000-4000-8000-000000000006', 'Standsteiger HR.', '1246a', 5.2, { active: false }),
  ];
  const r = rng(42);
  const sessions = [];
  const trained = exercises.slice(0, 5);
  for (let day = 240; day >= 0; day -= 1 + Math.floor(r() * 5)) {
    for (const e of trained) {
      if (r() < 0.45) continue;
      const n = 3 + Math.floor(r() * 9);
      const skill = 0.55 + (240 - day) / 240 * 0.25;   // wird mit der Zeit besser
      const entries = [];
      for (let i = 0; i < n; i++) {
        const x = r();
        entries.push(x < skill ? 'success' : (e.category_mode === 3 && x < skill + 0.12 ? 'third' : 'fail'));
      }
      sessions.push({
        id: uuid(), athlete_id: day % 11 === 0 ? A2 : A1, exercise_id: e.id, date: isoDaysAgo(day), entries,
        notes: '', exercise_name: e.name, with_rope: e.has_rope_variant ? r() < 0.6 : null, rep_count: null,
        created_at: now, created_by: ME, deleted_at: null,
      });
    }
  }
  const progEx = [
    { code: '1103a', name: 'Sattelstand HR.', points: 5.7 },
    { code: '1186a', name: 'Maute-Sprung', points: 7.3, marked: true },
    { code: '1124c', name: 'Lenkerstand', points: 8.8 },
    { code: '1237a', name: 'Steiger rw.', points: 4.4 },
    { code: '1121a', name: 'Kopfstand HR.', points: 4.4 },
    { code: '1246a', name: 'Standsteiger HR.', points: 5.2, marked: true },
    { code: '1104o', name: 'Frontlenkerstanddrehung aus Reitsitz T', points: 7.3 },
    { code: '1284a', name: 'Übergang Reitsitzsteiger Steuerrohrsteiger', points: 5.3 },
  ];
  const programs = [
    { id: 'p0000000-0000-4000-8000-000000000001', owner_id: ME, athlete_id: A1, name: '1er Kürprogramm',
      discipline: '1er', exercises: progEx, created_at: '2025-09-01T10:00:00Z', deleted_at: null,
      // Zwei Blöcke, damit „Block fahren" und die Durchlauf-Liste im Demo
      // etwas zeigen — und damit beides ohne Anmeldung prüfbar bleibt.
      blocks: [
        { id: 'b1', name: 'Anfang', idx: [0, 1, 2],
          codes: [progEx[0].code, progEx[1].code, progEx[2].code], targetSec: 45 },
        { id: 'b2', name: 'Schluss', idx: [3, 4, 5],
          codes: [progEx[3].code, progEx[4].code, progEx[5].code], targetSec: 38 },
      ] },
    // Absichtlich in der Schreibweise der nativen App: beide schreiben in dieselbe
    // Tabelle, und ein so gespeichertes Programm fiel bis zum 01.11.2026 aus der
    // Reglement-Prüfung und zeigte eine leere Übungsauswahl. Die Demo deckt jetzt
    // beide Schreibweisen ab, damit das nicht unbemerkt zurückkommt.
    { id: 'p0000000-0000-4000-8000-000000000002', owner_id: ME, athlete_id: A2, name: 'Lena Kür',
      discipline: '1er Kunstrad', exercises: progEx.slice(0, 5).map(({ marked, ...e }) => e), created_at: '2025-10-01T10:00:00Z', deleted_at: null },
  ];
  const table = (seedN) => {
    const rr = rng(seedN);
    return progEx.map(e => {
      const t = { code: e.code, name: e.name, points: e.points };
      if (rr() < 0.5) t.cross = 1 + Math.floor(rr() * 2);
      if (rr() < 0.4) t.wave = 1;
      if (rr() < 0.15) t.bar = 1;
      if (rr() < 0.08) t.schwPct = 10;
      return t;
    });
  };
  const comp = (id, name, daysAgo, kind, s1, s2, kg = 2) => ({
    id, athlete_id: A1, program_id: programs[0].id, name, date: isoDaysAgo(daysAgo), location: kind === 'training' ? '' : 'Stuttgart',
    host: '', start_nr: '', table1: table(s1), table2: kg > 1 ? table(s2) : [], table3: null, table4: null,
    kampfgerichte: kg, abzug_gesamt: false, t1_schwierigkeit: 0, t2_schwierigkeit: 0, pdf_ref: null, target_score: null,
    kind, created_at: now, created_by: ME, deleted_at: null,
    // Den Jahrgang setzt in der echten Datenbank ein Trigger aus dem Datum.
    // Hier dieselbe Regel, damit der Demo nicht anders aussieht als das Echte.
    rules_version: isoDaysAgo(daysAgo).slice(0, 4) >= '2026' ? '2026'
      : isoDaysAgo(daysAgo).slice(0, 4) >= '2025' ? '2025' : '2023',
  });
  const competitions = [
    comp('c0000000-0000-4000-8000-000000000001', 'Kreismeisterschaft', 200, 'wettkampf', 11, 12),
    comp('c0000000-0000-4000-8000-000000000002', 'Bezirksmeisterschaft', 150, 'wettkampf', 21, 22),
    comp('c0000000-0000-4000-8000-000000000003', 'Landesmeisterschaft BW', 90, 'wettkampf', 31, 32),
    comp('c0000000-0000-4000-8000-000000000004', 'Deutschland-Cup', 30, 'wettkampf', 41, 42),
    comp('c0000000-0000-4000-8000-000000000005', 'Training', 12, 'training', 51, 0, 1),
    comp('c0000000-0000-4000-8000-000000000006', 'Training', 3, 'training', 61, 0, 1),
  ];
  return {
    profiles: [
      { id: ME, role: 'coach', display_name: 'Ruben', last_name: 'Geyer', setup_done: true, license_no: '12345', created_at: '2024-01-01T10:00:00Z' },
      { id: OTHER_COACH, role: 'coach', display_name: 'Theresa', last_name: 'Trainerin', license_no: null, created_at: '2024-01-01T10:00:00Z' },
    ],
    athletes,
    team_members: [
      { id: uuid(), team_id: T1, athlete_id: A1, role: 'captain', added_by: ME, created_at: now },
      { id: uuid(), team_id: T1, athlete_id: A2, role: 'member', added_by: ME, created_at: now },
    ],
    // Ein Mit-Trainer, damit der Trainer-Bereich im Demo-Modus überhaupt Zeilen hat
    // (sonst bleibt die Rückfrage beim Entfernen ungeprüft).
    athlete_coaches: [
      { athlete_id: A1, coach_id: OTHER_COACH, is_admin: false, added_at: '2024-02-01T10:00:00Z' },
    ],
    coach_invites: [],
    exercises, sessions, programs, competitions,
    // Rückmeldungen — einmal mit Übung, einmal mit Noten, einmal ohne Übung
    // (zum ganzen Lehrgangstag). Ohne sie wäre nur der leere Zustand prüfbar.
    feedback_entries: [
      // Eins an der VARIANTE und zwei an der GRUNDÜBUNG: nur so ist im Demo
      // zu sehen, dass das Feedback zum „Drehsprung" auch bei „Drehsprung
      // 2-fach" auftaucht — der Fall, den Ruben am 17.12.2026 meinte.
      { id: uuid(), athlete_id: A1, exercise_ref: null,
        exercise_name: 'Drehsprung 2-fach T', exercise_code: '1175b',
        fehlerbild: 'Zweite Drehung verliert Höhe',
        handlungsanweisung: 'Nach der ersten Drehung Spannung halten, nicht nachgeben',
        dartfish_url: '', context: '', given_by: 'Dieter Maute', feedback_type: '',
        given_on: isoDaysAgo(0), group_id: null, given_by_user: null,
        created_by: ME, created_at: now, deleted_at: null },
      { id: uuid(), athlete_id: A1, exercise_ref: null, base_code: 'B-1er-drehsprung',
        exercise_name: 'Drehsprung', exercise_code: '',
        fehlerbild: 'Stößt sich mit Fuß am Trainer ab',
        handlungsanweisung: 'Ohne Abdruck rausspringen, nach außen-vorne',
        dartfish_url: '', context: '', given_by: 'Dieter Maute', feedback_type: '',
        given_on: isoDaysAgo(2), group_id: null, given_by_user: null,
        created_by: ME, created_at: now, deleted_at: null },
      { id: uuid(), athlete_id: A1, exercise_ref: null, base_code: 'B-1er-drehsprung',
        exercise_name: 'Drehsprung', exercise_code: '',
        fehlerbild: 'Körper schwingt noch zu niedrig',
        handlungsanweisung: 'Schultern deutlich weiter vor, Beine schließen und warten',
        dartfish_url: '', context: '', given_by: '', feedback_type: '',
        given_on: isoDaysAgo(5), group_id: null, given_by_user: null,
        created_by: ME, created_at: now, deleted_at: null },
      { id: uuid(), athlete_id: A1, exercise_ref: 'e0000000-0000-4000-8000-000000000002',
        exercise_name: 'Lenkerstand', exercise_code: '',
        fehlerbild: 'Auslösen nicht effektiv, Lenkerbewegung beim Vordrehen',
        handlungsanweisung: 'Verdrehen langsam beschleunigen, weiter und mit mehr Armspannung',
        dartfish_url: '', context: '', given_by: '', feedback_type: '',
        given_on: isoDaysAgo(0), group_id: G1, given_by_user: ME,
        created_by: ME, created_at: now, deleted_at: null },
      { id: uuid(), athlete_id: A1, exercise_ref: 'e0000000-0000-4000-8000-000000000001',
        exercise_name: 'Maute-Sprung', exercise_code: '',
        fehlerbild: 'viel Bewegung im Oberkörper',
        handlungsanweisung: 'Schwung aus der Drehung mitnehmen',
        dartfish_url: 'https://dartfi.sh/beispiel', context: '', given_by: 'Dieter Maute', feedback_type: '',
        r_technik: 3, r_ausfuehrung: 2, r_fortschritt: 3, r_programm: 2, r_wettkampf: 2,
        given_on: isoDaysAgo(1), group_id: G1, given_by_user: null,
        created_by: ME, created_at: new Date(Date.now() - 86400000).toISOString(), deleted_at: null },
      // Drei Einträge mit freiem Übungsnamen und ohne Zuordnung — so kamen
      // die 170 importierten Rückmeldungen an. Damit lässt sich „Übungen
      // zuordnen" im Demo-Modus durchspielen, Tippfehler inklusive.
      { id: uuid(), athlete_id: A1, exercise_ref: null, exercise_name: 'Drehsprung', exercise_code: '',
        fehlerbild: 'Absprung zu früh', handlungsanweisung: 'Erst abdrücken, dann drehen',
        dartfish_url: '', context: '', given_by: 'Dieter Maute', feedback_type: '',
        given_on: isoDaysAgo(5), group_id: G1, given_by_user: null,
        created_by: ME, created_at: now, deleted_at: null },
      { id: uuid(), athlete_id: A1, exercise_ref: null, exercise_name: 'Drehspung', exercise_code: '',
        fehlerbild: 'Landung unsicher', handlungsanweisung: 'Blick nach vorn halten',
        dartfish_url: '', context: '', given_by: 'Dieter Maute', feedback_type: '',
        given_on: isoDaysAgo(12), group_id: G1, given_by_user: null,
        created_by: ME, created_at: now, deleted_at: null },
      { id: uuid(), athlete_id: A1, exercise_ref: null, exercise_name: 'Sprung', exercise_code: '',
        fehlerbild: 'Zu wenig Höhe', handlungsanweisung: 'Mehr Schwung aus dem Anlauf',
        dartfish_url: '', context: '', given_by: 'Dieter Maute', feedback_type: '',
        given_on: isoDaysAgo(20), group_id: G1, given_by_user: null,
        created_by: ME, created_at: now, deleted_at: null },
      { id: uuid(), athlete_id: A1, exercise_ref: null, exercise_name: '', exercise_code: '',
        fehlerbild: 'Nach zwei Runden war es relativ monoton',
        handlungsanweisung: 'Die einzelnen Übungen sind gut auftrainiert — jetzt am Übergang arbeiten',
        dartfish_url: '', context: '', given_by: '', feedback_type: '',
        given_on: isoDaysAgo(9), group_id: null, given_by_user: ME,
        created_by: ME, created_at: new Date(Date.now() - 9 * 86400000).toISOString(), deleted_at: null },
    ],
    // Gruppen: eine geleitete (Lehrgang) und eine, in der ich nur Mitglied bin.
    groups: [
      { id: G1, name: 'Lehrgang Albstadt', kind: 'lehrgang', created_by: ME,
        join_code: 'K7FMQ2', note: null, created_at: '2026-08-01T10:00:00Z', deleted_at: null },
      { id: G2, name: 'C-Kader', kind: 'kader', created_by: OTHER_COACH,
        join_code: null, note: null, created_at: '2026-02-01T10:00:00Z', deleted_at: null },
    ],
    group_members: [
      { id: uuid(), group_id: G1, user_id: ME, athlete_id: A1, role: 'leiter', share: 'feedback', joined_at: now, added_by: ME },
      { id: uuid(), group_id: G1, user_id: null, athlete_id: A2, role: 'sportler', share: 'feedback', joined_at: now, added_by: ME },
      { id: uuid(), group_id: G2, user_id: ME, athlete_id: A1, role: 'sportler', share: 'feedback', joined_at: now, added_by: OTHER_COACH },
    ],
    // Zwei Ziele an einer Übung, eins ohne und eins mit Seil — ohne sie wäre
    // nur der leere Zustand („Ziel setzen") prüfbar.
    goals: [[false, 90, -64, 70], [true, 80, -40, 55]].map(([rope, quote, frist, start]) => ({
      id: uuid(), owner_id: ME, athlete_id: A1,
      exercise_id: 'e0000000-0000-4000-8000-000000000001',
      stage: 'einzeln', target_rate: quote, due_date: isoDaysAgo(frist),
      counting: 'strict', rope, note: null, start_rate: start,
      achieved_at: null, created_at: new Date(Date.now() - 56 * 86400000).toISOString(),
      deleted_at: null,
    })),
    user_data_snapshots: [{ user_id: ME, updated_at: now, data: {
      migrated_to_tables: true, athletes: [], programs: [], sessions: [], exercises: [], competitions: [], trainingPlans: [],
    } }],
    // Block-Durchläufe — dieselben 15 wie in der iPhone-Demo (AppData.swift).
    //
    // ⚠️ Die Menge ist Absicht: die Übersicht nach einem Lauf erscheint erst ab
    // zehn Wertungen. Mit den drei Läufen, die hier bis zum 23.12.2026 standen,
    // war sie im Web gar nicht prüfbar — und wurde deshalb nie angesehen.
    // „Anfang" hat zehn (Übersicht kommt), „Schluss" fünf (Übersicht kommt nicht).
    // KEIN Lauf trägt `entries`: so schreibt das Erfassen seit dem 21.12.2026.
    block_runs: [
      ['b1', 'Anfang', 2, 41.8, 45, true],
      ['b1', 'Anfang', 5, 42.4, 45, true],
      ['b1', 'Anfang', 9, 43.2, 45, true, 'sauber durch'],
      ['b1', 'Anfang', 13, 44.1, 45, true],
      ['b1', 'Anfang', 17, 45.5, 45, false, 'Steiger gewackelt'],
      ['b1', 'Anfang', 23, 44.8, 45, true],
      ['b1', 'Anfang', 30, 46.3, 45, false],
      ['b1', 'Anfang', 37, 47.1, 45, true],
      ['b1', 'Anfang', 45, 47.9, 45, false],
      ['b1', 'Anfang', 58, 49.0, 45, false],
      ['b2', 'Schluss', 3, 36.8, 38, true],
      ['b2', 'Schluss', 8, 37.2, 38, true],
      ['b2', 'Schluss', 16, 38.6, 38, false],
      ['b2', 'Schluss', 27, 37.9, 38, true],
      ['b2', 'Schluss', 41, null, 38, true, 'ohne Uhr gefahren'],
    ].map(([block, name, tage, sek, soll, ok, notiz = '']) => ({
      id: uuid(), athlete_id: A1, program_id: 'p0000000-0000-4000-8000-000000000001',
      block_id: block, block_name: name, date: isoDaysAgo(tage), seconds: sek,
      target_seconds: soll, entries: [], ok, notes: notiz, created_by: ME,
      created_at: new Date(Date.now() - tage * 86400000).toISOString(), deleted_at: null,
    })),
    clubs: [{ id: uuid(), name: 'RKV Denkendorf', normalized: 'rkv denkendorf', usage_count: 5 }],
    uci_exercises: [],          // leer → App nimmt das eingebaute Reglement
    // Grundübungen — die Ebene über dem Reglement. Ohne sie wäre im Demo
    // weder der Picker-Abschnitt noch der Block „Allgemein zu …" zu sehen.
    base_exercises: [
      { code: 'B-1er-drehsprung', name_de: 'Drehsprung', name_en: 'Spin jump',
        name_fr: 'Saut pivoté', discipline: '1er', kind: 'dach' },
      { code: 'B-1er-lenkerhandstand', name_de: 'Lenkerhandstand', name_en: 'Handlebar handstand',
        name_fr: 'Appui tendu renversé au guidon', discipline: '1er', kind: 'ausfuehrung' },
      { code: 'B-1er-steiger', name_de: 'Steiger', name_en: 'Riser',
        name_fr: 'Cabré', discipline: '1er', kind: 'ausfuehrung' },
    ],
    base_exercise_members: [
      { base_code: 'B-1er-drehsprung', uci_code: '1175a' },
      { base_code: 'B-1er-drehsprung', uci_code: '1175b' },
      { base_code: 'B-1er-drehsprung', uci_code: '1175c' },
      { base_code: 'B-1er-lenkerhandstand', uci_code: '1124c' },
    ],
    // Gültigkeitskalender der Reglement-Jahrgänge. Ohne ihn stünde im Demo
    // bei jedem Wettkampf derselbe Jahrgang, und ein Bogen nach älterer
    // Fassung wäre nicht prüfbar.
    uci_versions: [
      { version: '2017', valid_from: '2017-01-01', valid_to: '2017-12-31' },
      { version: '2018', valid_from: '2018-01-01', valid_to: '2019-12-31' },
      { version: '2020', valid_from: '2020-01-01', valid_to: '2020-12-31' },
      { version: '2021', valid_from: '2021-01-01', valid_to: '2021-12-31' },
      { version: '2022', valid_from: '2022-01-01', valid_to: '2022-12-31' },
      { version: '2023', valid_from: '2023-01-01', valid_to: '2024-12-31' },
      { version: '2025', valid_from: '2025-01-01', valid_to: '2025-12-31' },
      { version: '2026', valid_from: '2026-01-01', valid_to: '2026-12-31' },
      { version: '2027', valid_from: '2027-01-01', valid_to: null },
    ],
    app_notices: [],
    app_notices_dismissed: [],
  };
}

// ---- Speicher -----------------------------------------------------------

let db = null;
function load() {
  if (db) return db;
  try { db = JSON.parse(localStorage.getItem(DB_KEY) || 'null'); } catch { db = null; }
  if (!db) { db = seed(); persist(); }
  return db;
}
function persist() { try { localStorage.setItem(DB_KEY, JSON.stringify(db)); } catch { /* voll */ } }
function table(name) { const d = load(); if (!d[name]) d[name] = []; return d[name]; }
const clone = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));

// Derselbe Riegel wie in der Datenbank (Index goals_aktiv_einmalig): je Sportler,
// Übung, Stufe und Seil-Wahl höchstens ein offenes Ziel. `null` ist ein eigener Platz.
function zielDoppelt(rows) {
  const offen = rows.filter(g => !g.deleted_at && !g.achieved_at)
    .map(g => [g.athlete_id, g.exercise_id, g.stage, g.rope ?? null].join('|'));
  return new Set(offen).size < offen.length;
}

// Dieselben Fremdschlüssel wie in der Datenbank — nur so lässt sich „vom Server
// abgelehnt" im Demo nachspielen.
const BEZUG = { sessions: { athlete_id: 'athletes', exercise_id: 'exercises' },
                competitions: { athlete_id: 'athletes', program_id: 'programs' } };
function verweisFehlt(t, zeilen, neu) {
  for (const z of zeilen) for (const [feld, ziel] of Object.entries(BEZUG[t] || {})) {
    if (z[feld] == null) {
      if (neu && feld !== 'program_id') return { code: '23502', message: `null value in column "${feld}" violates not-null constraint` };
    } else if (!table(ziel).some(x => x.id === z[feld])) {
      return { code: '23503', message: `insert or update on table "${t}" violates foreign key constraint "${t}_${feld}_fkey"` };
    }
  }
  return null;
}

// ---- Abfragen (PostgREST-ähnlich) ---------------------------------------

class Query {
  constructor(tableName) {
    this.t = tableName; this.op = 'select'; this.payload = null; this.filters = [];
    this.orderBy = []; this.lim = null; this.rng = null; this.one = null; this.returning = false; this.opts = {};
  }
  select(_cols, o = {}) { if (this.op !== 'select') this.returning = true; if (o.count) this.countMode = o.count; if (o.head) this.head = true; return this; }
  insert(v) { this.op = 'insert'; this.payload = v; return this; }
  upsert(v, opts = {}) { this.op = 'upsert'; this.payload = v; this.opts = opts; return this; }
  update(v) { this.op = 'update'; this.payload = v; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.filters.push(r => r[c] === v || (r[c] != null && v != null && String(r[c]) === String(v))); return this; }
  neq(c, v) { this.filters.push(r => r[c] !== v); return this; }
  is(c, v) { this.filters.push(r => (v === null ? r[c] == null : r[c] === v)); return this; }
  gte(c, v) { this.filters.push(r => r[c] != null && r[c] >= v); return this; }
  gt(c, v) { this.filters.push(r => r[c] != null && r[c] > v); return this; }
  lte(c, v) { this.filters.push(r => r[c] != null && r[c] <= v); return this; }
  lt(c, v) { this.filters.push(r => r[c] != null && r[c] < v); return this; }
  in(c, arr) { this.filters.push(r => (arr || []).includes(r[c])); return this; }
  not(c, op, v) {
    if (op === 'is') this.filters.push(r => (v === null ? r[c] != null : r[c] !== v));
    else if (op === 'eq') this.filters.push(r => r[c] !== v);
    return this;
  }
  contains(c, v) { this.filters.push(r => Array.isArray(r[c]) && [].concat(v).every(x => r[c].includes(x))); return this; }
  match(obj) { for (const [k, v] of Object.entries(obj || {})) this.eq(k, v); return this; }
  order(c, { ascending = true } = {}) { this.orderBy.push([c, ascending]); return this; }
  limit(n) { this.lim = n; return this; }
  range(a, b) { this.rng = [a, b]; return this; }
  single() { this.one = 'single'; return this; }
  maybeSingle() { this.one = 'maybe'; return this; }
  throwOnError() { return this; }
  abortSignal() { return this; }
  // Nur eq und eine Ebene and(…) — mehr benutzt die App nicht.
  or(ausdruck) {
    const teil = (t) => { const [c, , ...v] = t.split('.'); return (r) => String(r[c]) === v.join('.'); };
    const teile = (ausdruck.match(/and\([^)]*\)|[^,]+/g) || []).map(t => {
      const alle = (t.startsWith('and(') ? t.slice(4, -1).split(',') : [t]).map(teil);
      return (r) => alle.every(f => f(r));
    });
    this.filters.push(r => teile.some(f => f(r)));
    return this;
  }
  // Schwaches Netz nachstellen, in der Konsole: `demoNetz = 'weg'` (jede Anfrage
  // scheitert), `'stumm'` (Schreiben kommt an, nur die Antwort nicht), `'athletes'`
  // (nur diese Tabelle scheitert) oder `demoNetz = 3000` (jede dauert drei Sekunden).
  then(res, rej) {
    const netz = typeof window === 'undefined' ? null : window.demoNetz;
    const warten = netz > 0 ? new Promise(r => setTimeout(r, netz)) : Promise.resolve();
    return warten.then(() => {
      const antwort = netz === 'weg' || netz === this.t ? null : this.run();
      return antwort && (netz !== 'stumm' || this.op === 'select') ? antwort
        : { data: null, error: { message: 'TypeError: Failed to fetch', code: '' } };
    }).then(res, rej);
  }

  run() {
    const rows = table(this.t);
    const match = (r) => this.filters.every(f => f(r));
    let out = [];
    if (this.t === 'goals' && (this.op === 'insert' || this.op === 'update') && zielDoppelt(this.op === 'insert'
      ? [...rows, ...[].concat(this.payload)] : rows.map(r => (match(r) ? { ...r, ...this.payload } : r)))) {
      return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "goals_aktiv_einmalig"' } };
    }
    if (this.op === 'insert' || this.op === 'upsert' || this.op === 'update') {
      const error = verweisFehlt(this.t, [].concat(this.payload || []), this.op !== 'update');
      if (error) return { data: null, error };
    }
    if (this.op === 'select') {
      out = rows.filter(match);
    } else if (this.op === 'insert' || this.op === 'upsert') {
      const list = [].concat(this.payload || []);
      const key = (this.opts.onConflict || (this.t === 'user_data_snapshots' ? 'user_id' : 'id')).split(',')[0].trim();
      for (const raw of list) {
        // Wie PostgREST: undefined-Felder fallen beim JSON weg und bleiben unverändert.
        const row = JSON.parse(JSON.stringify(raw));
        if (this.t !== 'user_data_snapshots' && this.t !== 'app_notices_dismissed' && !row.id) row.id = uuid();
        if (this.op === 'insert' && this.t === 'user_data_snapshots' && rows.some(x => x[key] === row[key])) {
          return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "user_data_snapshots_pkey"' } };
        }
        const i = (this.op === 'upsert' && row[key] != null) ? rows.findIndex(x => x[key] === row[key]) : -1;
        if (i >= 0 && this.opts.ignoreDuplicates) continue;
        if (i >= 0) { rows[i] = { ...rows[i], ...row }; out.push(rows[i]); continue; }
        // Nur beim Anlegen: Spalten-Defaults wie in der DB.
        if (!row.created_at && this.t !== 'user_data_snapshots') row.created_at = new Date().toISOString();
        if (this.t === 'sessions' || this.t === 'competitions') row.created_by = row.created_by || ME;
        rows.push(row); out.push(row);
      }
      persist();
    } else if (this.op === 'update') {
      // Kopie: sonst teilten sich „Server“ und Anzeige dieselben Objekte.
      for (let i = 0; i < rows.length; i++) if (match(rows[i])) { rows[i] = { ...rows[i], ...clone(this.payload) }; out.push(rows[i]); }
      persist();
    } else if (this.op === 'delete') {
      const keep = [];
      for (const r of rows) (match(r) ? out : keep).push(r);
      load()[this.t] = keep; persist();
    }
    for (const [c, asc] of [...this.orderBy].reverse()) {
      out = [...out].sort((a, b) => {
        const x = a[c], y = b[c];
        if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
        return (x < y ? -1 : x > y ? 1 : 0) * (asc ? 1 : -1);
      });
    }
    if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
    if (this.lim != null) out = out.slice(0, this.lim);
    // count/head wie supabase-js: Anzahl der Treffer, bei head ohne Zeilen.
    if (this.countMode && this.op === 'select') return { data: this.head ? null : clone(out), count: out.length, error: null };
    const data = clone(out);
    if (this.op !== 'select' && !this.returning && !this.one) return { data: null, error: null };
    if (this.one === 'single') {
      if (data.length !== 1) return { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned', code: 'PGRST116' } };
      return { data: data[0], error: null };
    }
    if (this.one === 'maybe') return { data: data[0] || null, error: null };
    return { data, error: null };
  }
}

// ---- RPCs (nachgebildet, so weit die App sie braucht) --------------------

function rpc(name, args = {}) {
  const athletes = table('athletes');
  const ok = (data) => ({ data, error: null });
  const fail = (message) => ({ data: null, error: { message } });
  const canManage = (id) => {
    const a = athletes.find(x => x.id === id);
    return !!a && (a.auth_user_id === ME || (a.auth_user_id == null && a.created_by_coach_id === ME));
  };
  switch (name) {
    case 'generate_claim_code': return ok(code6());
    case 'regenerate_team_join_code': {
      const t = athletes.find(x => x.id === args.team_uuid);
      if (!t || !canManage(t.id)) return fail('Keine Berechtigung');
      t.join_code = code6(); persist(); return ok(t.join_code);
    }
    case 'generate_coach_invite': {
      if (!canManage(args.target_athlete_id)) return fail('Du darfst keinen Code fuer diesen Sportler generieren');
      const row = { id: uuid(), athlete_id: args.target_athlete_id, claim_code: code6(), label: args.label_text || null,
        claim_code_rotated_at: new Date().toISOString(), used_at: null, used_by_coach_id: null, created_at: new Date().toISOString() };
      table('coach_invites').push(row); persist();
      return ok({ id: row.id, claim_code: row.claim_code, label: row.label, rotated_at: row.claim_code_rotated_at });
    }
    case 'rotate_stale_coach_invites': return ok(0);
    case 'group_member_names': return ok(table('group_members').filter(m => m.group_id === args.gid).map(m => {
      const a = athletes.find(x => x.id === m.athlete_id);
      return { athlete_id: m.athlete_id, vorname: a?.name, nachname: a?.last_name };
    }));
    case 'join_team': {
      const t = athletes.find(x => x.type === 'team' && x.join_code && x.join_code === String(args.input_code || args.code || '').trim().toUpperCase());
      if (!t) return fail('Code ungültig');
      const me = athletes.find(x => x.auth_user_id === ME);
      const tm = table('team_members');
      if (me && !tm.some(m => m.team_id === t.id && m.athlete_id === me.id)) tm.push({ id: uuid(), team_id: t.id, athlete_id: me.id, role: 'member', added_by: ME, created_at: new Date().toISOString() });
      persist(); return ok({ team_id: t.id, team_name: t.name });
    }
    case 'regenerate_group_code': {
      const g = table('groups').find(x => x.id === args.gid);
      if (!g) return fail('Gruppe unbekannt');
      g.join_code = code6(); persist(); return ok(g.join_code);
    }
    case 'join_group': {
      const code = String(args.input_code || '').trim().toUpperCase();
      const g = table('groups').find(x => x.join_code && x.join_code === code && !x.deleted_at);
      if (!g) return fail('Code unbekannt');
      const me = athletes.find(x => x.auth_user_id === ME);
      const gm = table('group_members');
      if (!gm.some(m => m.group_id === g.id && m.user_id === ME)) {
        gm.push({ id: uuid(), group_id: g.id, user_id: ME, athlete_id: me?.id || null,
          role: 'sportler', share: 'feedback', joined_at: new Date().toISOString(), added_by: ME });
      }
      persist(); return ok(g.id);
    }
    // Seit 11.12.2026 holt die App Codes nur noch über Funktionen — die
    // Spalten sind in der echten Datenbank nicht mehr lesbar. Ohne diese drei
    // Fälle zeigt der Demo-Modus überall „—" statt eines Codes.
    case 'group_join_code': {
      const g = table('groups').find(x => x.id === args.gid);
      return ok(g ? g.join_code || null : null);
    }
    case 'group_by_code': {
      const code = String(args.input_code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const g = table('groups').find(x => x.join_code === code && !x.deleted_at);
      if (!g) return ok([{ out_name: null, out_members: null, out_status: 'unbekannt' }]);
      const n = table('group_members').filter(m => m.group_id === g.id).length;
      const drin = table('group_members').some(m => m.group_id === g.id && m.user_id === ME);
      return ok([{ out_name: g.name, out_members: n, out_status: drin ? 'schon_dabei' : 'offen' }]);
    }
    // Gibt es zu MEINEM Namen schon einen Sportler-Eintrag ohne Konto?
    // Gegen den Fall Romy Fleischer (28.08.2026): morgens legte jemand den
    // Eintrag an, abends meldete sie sich selbst an — und die Datenbank legte
    // stillschweigend einen zweiten an.
    // ⚠️ Der Vorname allein reicht NIE, es gibt drei Hannas: Nachname muss
    // vorhanden sein UND übereinstimmen. Dieselbe Regel wie in der Datenbank.
    // Namen, deren Zuordnung keine Entscheidung ist. Im Demo fest, damit die
    // Vorab-Runde prüfbar ist — in der Datenbank rechnet das eine Funktion.
    case 'eindeutige_zuordnungen':
      return ok([
        { name: 'Drehsprung', anzahl: 53, art: 'base',
          code: 'B-1er-drehsprung', ziel: 'Drehsprung' },
        { name: 'Lenkerhandstand', anzahl: 4, art: 'base',
          code: 'B-1er-lenkerhandstand', ziel: 'Lenkerhandstand' },
      ]);
    case 'namensgleicher_sportler_ohne_konto': {
      const ich = table('profiles').find(p => p.id === ME);
      const vn = String(ich?.display_name || '').trim().toLowerCase();
      const nn = String(ich?.last_name || '').trim().toLowerCase();
      if (!vn || !nn) return ok(false);
      return ok(athletes.some(a => !a.auth_user_id
        && String(a.name || '').trim().toLowerCase() === vn
        && String(a.last_name || '').trim().toLowerCase() === nn));
    }
    case 'my_athlete_codes':
      return ok(athletes
        .filter(a => a.auth_user_id === ME || a.created_by_coach_id === ME)
        .map(a => ({ athlete_id: a.id, claim_code: a.claim_code || null, join_code: a.join_code || null })));
    case 'athlete_codes': {
      const a = athletes.find(x => x.id === args.aid);
      if (!a) return fail('Kein Zugriff auf diesen Sportler');
      return ok([{ claim_code: a.claim_code || null, join_code: a.join_code || null }]);
    }
    case 'sportler_code_info': return ok({ status: 'unbekannt' });
    case 'redeem_athlete_code': return fail('Im Demo-Modus nicht möglich (braucht ein zweites Konto).');
    case 'move_athlete_data': {
      const { p_source, p_target, p_sessions = true, p_competitions = true } = args;
      if (!canManage(p_source)) return fail('Keine Berechtigung');
      let s = 0, c = 0;
      if (p_sessions) for (const r of table('sessions')) if (r.athlete_id === p_source && !r.deleted_at) { r.athlete_id = p_target; s++; }
      if (p_competitions) for (const r of table('competitions')) if (r.athlete_id === p_source && !r.deleted_at) { r.athlete_id = p_target; c++; }
      persist(); return ok({ sessions: s, competitions: c });
    }
    case 'merge_athlete': {
      const { p_source, p_target } = args;
      for (const r of table('sessions')) if (r.athlete_id === p_source) r.athlete_id = p_target;
      for (const r of table('competitions')) if (r.athlete_id === p_source) r.athlete_id = p_target;
      load().athletes = athletes.filter(a => a.id !== p_source); persist(); return ok(true);
    }
    // --- Übungsnamen zuordnen ------------------------------------------
    //
    // Nachbau für den Demo-Modus. Die echten Funktionen rechnen in der
    // Datenbank mit Trigramm-Ähnlichkeit gegen 2069 Reglement-Zeilen; hier
    // reicht eine Handvoll fester Fälle, damit die Oberfläche bedienbar ist.
    // Der Demo-Modus zeigt also das Verfahren, nicht die Suchqualität.
    case 'open_exercise_names': {
      const offen = table('feedback_entries').filter(f =>
        !f.deleted_at && f.exercise_name && String(f.exercise_name).trim()
        && !f.exercise_ref && !String(f.exercise_code || '').trim() && !f.base_code);
      const zaehler = new Map();
      for (const f of offen) {
        const k = f.exercise_name;
        const e = zaehler.get(k) || { name: k, anzahl: 0, letzter: null };
        e.anzahl += 1;
        if (!e.letzter || (f.given_on || '') > e.letzter) e.letzter = f.given_on || null;
        zaehler.set(k, e);
      }
      return ok([...zaehler.values()].sort((a, b) => b.anzahl - a.anzahl
        || a.name.localeCompare(b.name)));
    }
    case 'suggest_exercise_for_name': {
      const s = String(args.suchname || '').trim().toLowerCase();
      const treffer = [];
      // „Drehsprung" und seine Tippfehler → die Grundübung
      if (/^dreh?s?p?rung$|^drehsprung$|^drehspung$|^drehsrung$/.test(s)) {
        treffer.push({ art: 'base', code: 'B-1er-drehsprung', name: 'Drehsprung',
          discipline: '1er', punkte: null, guete: s === 'drehsprung' ? 1 : 0.49,
          grund: s === 'drehsprung' ? 'grundexakt' : 'aehnlich' });
      }
      if (s === 'sprung' || s.includes('maute')) {
        treffer.push({ art: 'uci', code: '1186a', name: 'Maute Sprung',
          discipline: '1er', punkte: 7.3, guete: 0.9, grund: 'anfang' });
      }
      if (s.includes('lenkerstand')) {
        treffer.push({ art: 'uci', code: '1124c', name: 'Lenkerstand S',
          discipline: '1er', punkte: 8.8, guete: 0.9, grund: 'anfang' });
      }
      return ok(treffer);
    }
    case 'assign_exercise_to_name': {
      const s = String(args.der_name || '').trim().toLowerCase();
      let n = 0;
      for (const f of table('feedback_entries')) {
        if (f.deleted_at) continue;
        if (String(f.exercise_name || '').trim().toLowerCase() !== s) continue;
        if (args.art === 'base') {
          if (f.base_code) continue;
          f.base_code = args.ziel_code;
        } else {
          if (String(f.exercise_code || '').trim()) continue;
          f.exercise_code = args.ziel_code;
        }
        n += 1;
      }
      persist();
      return ok(n);
    }

    case 'register_club': return ok(true);
    case 'migrate_blob_to_tables': return ok({ ok: true });
    case 'delete_my_account': return fail('Im Demo-Modus nicht möglich.');
    default: return fail('RPC ' + name + ' gibt es im Demo-Modus nicht.');
  }
}

// ---- Client -------------------------------------------------------------

export function createDemoClient() {
  load();
  // Zugriff von außen, um in der Konsole das iPhone zu spielen:
  // demoTabelle('user_data_snapshots')[0].data.trainingPlans.push(…)
  // Steht HIER und nicht oben: dort bliebe das ganze Demo im Live-Bundle hängen.
  window.demoTabelle = table;
  let signedIn = true;
  const listeners = new Set();
  const session = () => (signedIn ? { access_token: 'demo', token_type: 'bearer', user: { ...DEMO_USER, aud: 'authenticated' } } : null);
  const emit = (evt) => setTimeout(() => listeners.forEach(cb => { try { cb(evt, session()); } catch { /* egal */ } }), 0);
  const notInDemo = (what) => Promise.resolve({ data: null, error: { message: what + ' ist im Demo-Modus nicht verfügbar.' } });

  installFetchGuard();

  return {
    __demo: true,
    from: (t) => new Query(t),
    rpc: (name, args) => Promise.resolve().then(() => rpc(name, args)),
    functions: { invoke: (name) => notInDemo('Server-Funktion „' + name + '"') },
    storage: { from: () => ({ upload: () => notInDemo('Datei-Upload'), getPublicUrl: () => ({ data: { publicUrl: '' } }), remove: () => notInDemo('Löschen') }) },
    channel: () => ({ on() { return this; }, subscribe() { return this; }, unsubscribe() {} }),
    removeChannel: () => {},
    auth: {
      getSession: async () => ({ data: { session: session() }, error: null }),
      getUser: async () => ({ data: { user: signedIn ? { ...DEMO_USER } : null }, error: null }),
      onAuthStateChange: (cb) => { listeners.add(cb); return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } }; },
      signInWithPassword: async () => { signedIn = true; emit('SIGNED_IN'); return { data: { session: session(), user: DEMO_USER }, error: null }; },
      signUp: async () => ({ data: { user: DEMO_USER, session: null }, error: null }),
      signOut: async () => { signedIn = false; emit('SIGNED_OUT'); return { error: null }; },
      updateUser: async (u) => ({ data: { user: { ...DEMO_USER, ...u } }, error: null }),
      verifyOtp: async () => { signedIn = true; emit('SIGNED_IN'); return { data: { session: session() }, error: null }; },
      setSession: async () => ({ data: { session: session() }, error: null }),
      resetPasswordForEmail: async () => ({ data: {}, error: null }),
      resend: async () => ({ data: {}, error: null }),
      exchangeCodeForSession: async () => ({ data: { session: session() }, error: null }),
    },
  };
}

// Fehlerberichte, Feedback-Mails und KI-Chat dürfen aus der Demo NICHT an den echten
// Server. `parse-maute` darf (liest nur eine Datei, speichert nichts).
function installFetchGuard() {
  if (window.__artcycDemoFetch) return;
  window.__artcycDemoFetch = true;
  const orig = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (/supabase\.co\//.test(url) && !/\/functions\/v1\/parse-maute/.test(url)) {
      console.info('[Demo] Anfrage abgefangen:', url.replace(/\?.*$/, ''));
      const body = /\/functions\/v1\/chat/.test(url)
        ? { reply: 'Der KI-Coach ist im Demo-Modus aus.', demo: true }
        : { ok: true, demo: true };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    return orig(input, init);
  };
}
