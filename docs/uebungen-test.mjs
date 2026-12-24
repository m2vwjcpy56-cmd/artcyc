// node docs/uebungen-test.mjs — Übung ändern: nur Geändertes hinaus, die dritte Kategorie behält ihren Namen.
import { kategorien, mitAenderungen } from '../src/lib/uebungen.js';
import { unterschied } from '../src/lib/warteschlange.js';
let ok = 0, n = 0; const t = (name, w) => { n++; if (w) ok++; else console.log('FALSCH', name); };
const j = JSON.stringify;

// ── Formular offen, darunter wird neu geladen (ein anderes Gerät war dran).
{
  const offen = { id: '00000000-0000-4000-8000-000000000001', name: 'Drehsprung', uci_code: null, base_code: null, points: 0, active: true, has_rope_variant: false, athlete_id: null };
  const formular = { name: 'Drehsprung', uci_code: null, base_code: null, points: 0, has_rope_variant: false, athlete_id: null };
  const dort = { ...offen, name: 'Drehsprung einfach', has_rope_variant: true, active: false, base_code: 'drehsprung' };
  const hinaus = (neu) => unterschied([dort], [mitAenderungen(dort, formular, { ...formular, ...neu })], 'exercise', (e) => e).map(o => o.row);
  t('nur die Punkte geändert: nur points geht hinaus', j(hinaus({ points: 4.5 })) === j([{ id: offen.id, points: 4.5 }]));
  t('nichts geändert: nichts geht hinaus', hinaus({}).length === 0);
  t('Name geändert: gilt, der Rest bleibt', j(hinaus({ name: 'Sprung' })) === j([{ id: offen.id, name: 'Sprung' }]));
  t('zurückgeändert auf den alten Stand: nicht geändert', hinaus({ name: 'Drehsprung' }).length === 0);
  t('geleert geht als null hinaus', j(unterschied([{ ...dort, uci_code: '1186a' }], [mitAenderungen({ ...dort, uci_code: '1186a' }, { uci_code: '1186a' }, { uci_code: null })], 'exercise', (e) => e)[0].row) === j({ id: offen.id, uci_code: null }));
  t('leer und fehlend ist dasselbe', !('uci_code' in mitAenderungen({ id: 'x' }, { uci_code: undefined }, { uci_code: null })));
}

// ── Dritte Kategorie
{
  const alt = { category_mode: 3, third_label: 'Mit Trainer', category_order: 'success,fail,third' };
  const k = (modus, name, von = alt, reihe = 'success,fail,third') => kategorien({ modus, name, reihe }, von, 'Gefährlich');
  const zwei = k(2, 'Mit Trainer');
  t('auf zwei gestellt: Name und Reihenfolge bleiben stehen', j(zwei) === j({ ...alt, category_mode: 2 }));
  t('… und zurück auf drei ist alles wieder da', j(k(3, zwei.third_label, zwei)) === j(alt));
  t('leeres Feld: der alte Name gilt', k(3, '  ').third_label === 'Mit Trainer');
  t('gab es keinen: der Vorgabetext', k(3, '', {}).third_label === 'Gefährlich' && k(3, undefined, null).third_label === 'Gefährlich');
  t('ohne Leerzeichen am Rand', k(3, ' Getroffen ').third_label === 'Getroffen');
  t('neue Übung mit zwei Kategorien: kein Name', k(2, 'Gefährlich', null).third_label === null);
}
console.log(`${ok}/${n} richtig`); process.exit(ok === n ? 0 : 1);
