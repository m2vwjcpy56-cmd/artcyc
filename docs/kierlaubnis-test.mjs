// node docs/kierlaubnis-test.mjs — KI nur mit Erlaubnis, und bei zwei Geräten gilt die jüngere Antwort.
import { antwortHalten, hatErlaubt, juengereAntwort, kiErlaubt, neueAntwort, setzeKiErlaubt } from '../src/lib/kierlaubnis.js';
import { abgleichen, anwenden, vormerken } from '../src/lib/plaene.js';
let ok = 0, n = 0; const t = (name, a, b) => { n++; if (JSON.stringify(a) === JSON.stringify(b)) ok++; else console.log('FALSCH', name, JSON.stringify(a), 'statt', JSON.stringify(b)); };
const A = (ja, am) => ({ ja, am }), frueh = '2026-12-24T08:00:00Z', spaet = '2026-12-24T09:00:00.000Z';

t('fehlt, halb oder nicht geladen: Nein', [null, undefined, {}, { kiErlaubnis: null }, { kiErlaubnis: { ja: 'true' } }, { kiErlaubnis: A(false, spaet) }].map(hatErlaubt), Array(6).fill(false));
t('Ja', hatErlaubt({ kiErlaubnis: A(true, frueh) }), true);
t('Format', neueAntwort(true, null, new Date(spaet)), { ja: true, am: spaet });
t('die Uhr hier geht nach: das Nein ist trotzdem das jüngere', [neueAntwort(false, A(true, '2026-12-24T09:03:00Z'), new Date(spaet)), juengereAntwort(neueAntwort(false, A(true, '2026-12-24T09:03:00Z'), new Date(spaet)), A(true, '2026-12-24T09:03:00Z')).ja],
  [A(false, '2026-12-24T09:03:00.001Z'), false]);
t('… geht sie vor oder steht dort nichts Lesbares, zählt sie', [neueAntwort(false, A(true, frueh), new Date(spaet)).am, neueAntwort(false, { ja: true }, new Date(spaet)).am], [spaet, spaet]);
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
// Hier zurückgenommen, dann schreibt 1.3.8 seinen Stand von gestern zurück
{
  const ja = A(true, frueh), nein = A(false, spaet);
  t('älteres Ja am Server: das Nein geht noch einmal hinaus', antwortHalten(nein, ja), { merken: nein, nachtragen: true });
  t('gar nichts mehr am Server: ebenso', antwortHalten(ja, undefined), { merken: ja, nachtragen: true });
  t('dieselbe Antwort: nichts zu tun', antwortHalten(nein, { ...nein }).nachtragen, false);
  t('auf einem anderen Gerät inzwischen erlaubt: das gilt', antwortHalten(A(false, frueh), A(true, spaet)), { merken: A(true, spaet), nachtragen: false });
  t('noch nie gefragt', antwortHalten(null, undefined), { merken: null, nachtragen: false });
  let vorgemerkt = null, zeile = { data: { trainingPlans: [{ id: 'p', name: 'von 1.3.8' }], kiErlaubnis: ja }, updated_at: 'a' };
  const hole = async () => { const { nachtragen, merken } = antwortHalten(nein, zeile.data.kiErlaubnis); if (nachtragen) vorgemerkt = vormerken(vorgemerkt, { felder: { kiErlaubnis: merken } }); return { data: zeile }; };
  const r = await abgleichen({ lies: () => vorgemerkt, schreib: (o) => { vorgemerkt = o; }, hole, aendere: async (data) => { zeile = { data, updated_at: 'b' }; return {}; }, lege: async () => ({}), grund: () => ({}) });
  t('durch den ganzen Abgleich: Nein hier und am Server, der Plan bleibt', [r.stand.kiErlaubnis, zeile.data.kiErlaubnis, zeile.data.trainingPlans[0].name, vorgemerkt.felder], [nein, nein, 'von 1.3.8', {}]);
}
t('anfangs gesperrt', kiErlaubt(), false); setzeKiErlaubt(true); t('dann frei', kiErlaubt(), true);
console.log(`${ok}/${n} bestanden`); process.exit(ok === n ? 0 : 1);
