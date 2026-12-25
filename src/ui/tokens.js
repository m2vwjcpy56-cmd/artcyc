// =============================================================
// ArtCyc Design-Tokens — Single Source of Truth (Phase 2)
// Werte hier ändern → app-weit konsistent. Verwendet vom Design-System
// (src/ui/primitives.jsx) und den V2-Screens.
// =============================================================
import {
  BadgeCheck, Calendar, CircleArrowOutDownRight, CircleCheck, CircleMinus, ClipboardList, Clock, Dumbbell,
  Flame, Hash, Layers, LineChart, MessageSquareText, Target, TrendingUp, Trophy, Users,
} from 'lucide-react';

// Verbindliche Status-Farbsemantik (identisch zu KPI-Karten, Labels, Charts).
// Rot NUR als Warnsignal, nie als dominante Hero-Wirkung. Dark-mode-fest
// (iOS-Systemfarben, auf hell + dunkel lesbar).
export const STATUS = {
  success: '#34C759', // Geklappt
  hit: '#FF9F0A',     // Getroffen
  danger: '#FF453A',  // Gefährlich
};

export const BRAND = '#FF9500'; // Akzent / Brand-Orange
export const TINT = '#007AFF';  // interaktiv (iOS-Blau)

// Radius-System → Card-Ränge (ein dominantes Objekt pro Screen = Hero).
export const RADIUS = {
  hero: 'rounded-[26px]',
  card: 'rounded-[22px]',
  tile: 'rounded-[20px]',
};

// Typo-Skala (strikt): eyebrow / metric / title / support / caption.
export const TYPE = {
  eyebrow: 'text-[12px] font-semibold uppercase tracking-wider',
  title: 'text-[15px] font-semibold',
  support: 'text-[15px] text-slate-500',
  caption: 'text-[12px] text-slate-400',
};

// Spacing (8pt-Grid): Sektionsabstand > Intra-Card. Bottom-Nav-Clearance.
export const SPACE = {
  screen: 'space-y-6',   // zwischen Sektionen
  section: 'space-y-3',  // innerhalb einer Sektion/Card
  navClear: 'pb-28',     // Platz für die Bottom-Bar
};

// Tonalität für Status-Flächen (Breakdown etc.). danger = zurückhaltend.
export const TONE = {
  success: { card: 'bg-emerald-50 border border-emerald-100', label: 'text-emerald-700', value: 'text-emerald-700', sub: 'text-emerald-600/70' },
  hit: { card: 'bg-amber-50 border border-amber-100', label: 'text-amber-700', value: 'text-amber-700', sub: 'text-amber-600/70' },
  danger: { card: 'card-surface', label: 'text-slate-500', value: 'text-rose-600', sub: 'text-slate-400' },
  neutral: { card: 'card-surface', label: 'text-slate-500', value: 'text-slate-900', sub: 'text-slate-400' },
};

// Die sechs Kennfarben (Bauvorlage 1.2). `kachel`: Fläche und Rand, `hell`: Symbol und
// Beschriftung, `grund`: breite Linien in Diagrammen. Ganze Klassennamen, nichts
// zusammensetzen, sonst fehlt die Farbe im Bau. Die Flächen stehen in index.css.
export const KENNFARBE = {
  bernstein: { kachel: 'kennkachel kennkachel-bernstein', hell: 'text-[#FFB340]', grund: '#FF9F0A' },
  violett:   { kachel: 'kennkachel kennkachel-violett',   hell: 'text-[#DA8FFF]', grund: '#BF5AF2' },
  gruen:     { kachel: 'kennkachel kennkachel-gruen',     hell: 'text-[#30DB5B]', grund: '#30D158' },
  blau:      { kachel: 'kennkachel kennkachel-blau',      hell: 'text-[#64B0FF]', grund: '#0A84FF' },
  rose:      { kachel: 'kennkachel kennkachel-rose',      hell: 'text-[#FF7A93]', grund: '#FF375F' },
  tuerkis:   { kachel: 'kennkachel kennkachel-tuerkis',   hell: 'text-[#5DE6FF]', grund: '#40C8E0' },
};

// Welche Kennzahl welche Farbe und welches Symbol hat (Bauvorlage 1.3), überall gleich. Wer eine
// Kachel baut, nennt die Kennzahl, nie die Farbe. In einem Überblick kommt keine Farbe zweimal vor.
export const KENNZAHL = {
  bestleistung: ['bernstein', Trophy],            // auch Endergebnis, Bestzeit
  verlauf:      ['bernstein', LineChart],
  schnitt:      ['violett', TrendingUp],          // Ø 12 Monate, Ø Wettkampf, Trend
  blockzeit:    ['violett', Clock],               // Schnitt der Blockzeiten
  letzter:      ['gruen', Calendar],              // Letzter, Letztes Programm, Frühere Trainings
  programm:     ['gruen', ClipboardList],         // Ergebnis eines gefahrenen Programms, Ø Training
  quote:        ['gruen', CircleCheck],           // Trainings-Erfolgsquote, Geklappt
  training:     ['gruen', BadgeCheck],            // Letztes Training
  wettkaempfe:  ['blau', Trophy],                 // Anzahl, Letzte Wettkämpfe, Im Wettkampf
  programme:    ['blau', ClipboardList],          // Anzahl
  sessions:     ['blau', Dumbbell],
  versuche:     ['blau', Hash],
  ziel:         ['blau', Target],                 // steht nur für ein Ziel
  abzug:        ['rose', CircleMinus],            // Ø Abzug, Abzug, Gesamt-Abzug, Wertungen
  hoechste:     ['rose', CircleArrowOutDownRight],   // Höchste Abzüge
  feedback:     ['rose', MessageSquareText],
  serie:        ['tuerkis', Flame],
  bloecke:      ['tuerkis', Layers],              // Gefahrene Blöcke, Gefahren
  kampfgericht1: ['blau', Users],
  kampfgericht2: ['gruen', Users],
  kampfgericht3: ['violett', Users],
  kampfgericht4: ['tuerkis', Users],
};
/** → { kachel, hell, grund, Symbol } zu einer Kennzahl aus der Liste oben. */
export const kennzahl = (art) => ({ ...KENNFARBE[KENNZAHL[art][0]], Symbol: KENNZAHL[art][1] });
