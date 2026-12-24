// node docs/kierlaubnis-test.mjs — KI nur mit Erlaubnis, und bei zwei Geräten gilt die jüngere Antwort.
import { hatErlaubt, juengereAntwort, kiErlaubt, neueAntwort, setzeKiErlaubt } from '../src/lib/kierlaubnis.js';
import { abgleichen, anwenden, vormerken } from '../src/lib/plaene.js';
let ok = 0, n = 0; const t = (name, a, b) => { n++; if (JSON.stringify(a) === JSON.stringify(b)) ok++; else console.log('FALSCH', name, JSON.stringify(a), 'statt', JSON.stringify(b)); };
const A = (ja, am) => ({ ja, am }), frueh = '2026-12-24T08:00:00Z', spaet = '2026-12-24T09:00:00.000Z';

t('fehlt, halb oder nicht geladen: Nein', [null, undefined, {}, { kiErlaubnis: null }, { kiErlaubnis: { ja: 'true' } }, { kiErlaubnis: A(false, spaet) }].map(hatErlaubt), Array(6).fill(false));
t('Ja', hatErlaubt({ kiErlaubnis: A(true, frueh) }), true);
t('Format', neueAntwort(true, new Date(spaet)), { ja: true, am: spaet });
t('die jüngere Antwort', [juengereAntwort(A(true, frueh), A(false, spaet)), juengereAntwort(A(true, spaet), A(false, frueh)), juengereAntwort(A(true, spaet), undefined), juengereAntwort(undefined, A(true, frueh))],
  [A(false, spaet), A(true, spaet), A(true, spaet), A(true, frueh)]);

// Hier ohne Netz erlaubt, danach am iPhone zurückgenommen
const offen = vormerken(null, { felder: { kiErlaubnis: A(true, frueh) } });
t('älteres Ja überschreibt kein jüngeres Nein', anwenden({ x: 1, kiErlaubnis: A(false, spaet) }, offen).kiErlaubnis, A(false, spaet));
t('jüngeres Nein überschreibt ein älteres Ja', anwenden({ kiErlaubnis: A(true, frueh) }, vormerken(null, { felder: { kiErlaubnis: A(false, spaet) } })).kiErlaubnis, A(false, spaet));
{
  let vorgemerkt = offen, zeile = { data: { fremd: 7, trainingPlans: [], kiErlaubnis: A(false, spaet) }, updated_at: 'a' };
  const r = await abgleichen({ lies: () => vorgemerkt, schreib: (o) => { vorgemerkt = o; }, hole: async () => ({ data: zeile }), aendere: async (data) => { zeile = { data, updated_at: 'b' }; return {}; }, lege: async () => ({}), grund: () => ({}) });
  t('auch durch den ganzen Abgleich, fremde Felder bleiben', [r.stand.kiErlaubnis, zeile.data.fremd, vorgemerkt.felder], [A(false, spaet), 7, {}]);
}
t('anfangs gesperrt', kiErlaubt(), false); setzeKiErlaubt(true); t('dann frei', kiErlaubt(), true);
console.log(`${ok}/${n} bestanden`); process.exit(ok === n ? 0 : 1);
