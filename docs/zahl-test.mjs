// node docs/zahl-test.mjs — Runden und Schreiben von Zahlen in der Anzeige
import { achse, runde, fest, anzahlText, zahlText, zahlKurz, setzeZahlSprache } from '../src/lib/zahl.js';
import { zeitText, zeitAbweichung, zeitLesen } from '../src/lib/bloecke.js';
let ok = 0, n = 0;
const t = (name, ist, soll) => { n++; const gut = JSON.stringify(ist) === JSON.stringify(soll); if (gut) ok++; console.log((gut ? '  ✓ ' : '  ✗ ') + name + (gut ? '' : `  ist ${JSON.stringify(ist)}, soll ${JSON.stringify(soll)}`)); };

t('Hälfte geht nach oben, zwei Stellen', fest(44.025), '44.03');
t('dieselbe Zahl mit Rauschen nach unten', fest(44.02499999999999), '44.03');
t('und nach oben', fest(44.02500000000001), '44.03');
t('Hälfte geht nach oben, eine Stelle', fest(0.25, 1), '0.3');
t('auch wo die Fließkommazahl darunter liegt', fest(0.35, 1), '0.4');
t('1,005 wird 1,01', fest(1.005), '1.01');
t('knapp darunter bleibt darunter', fest(44.0249), '44.02');
t('Minus rundet weg von der Null', fest(-44.025), '-44.03');
t('nie minus null', Object.is(runde(-0.001), 0), true);
t('schon gerundet bleibt', [130.5, 0, 17.3, 200].map(x => runde(x)), [130.5, 0, 17.3, 200]);
t('Mittel in jeder Reihenfolge gleich',
  new Set([[43.15, 44.9], [44.9, 43.15], [0.1, 0.2, 131.775]].map(l => fest(l.reduce((a, b) => a + b, 0) / l.length))).size, 1);
t('ganze Anzahl ohne Komma', anzahlText(12), '12');
t('halbe Anzahl', anzahlText(5.5), '5,5');
t('Summe von Dritteln', anzahlText(5 / 3 + 7 / 3 + 1 / 3), '4,3');
t('Rauschen wird ganz', anzahlText(0.1 + 0.2 + 2.7), '3');
t('fast ganz', anzahlText(2.96), '3');

// Komma oder Punkt nach der Sprache der App
const alles = () => [zahlText(123.45), zahlText(7.25, 1), zahlKurz(47.2), zahlKurz(10), anzahlText(5.5), zeitText(41.8, true), zeitAbweichung(-1.2)];
const KOMMA = ['123,45', '7,3', '47,2', '10', '5,5', '0:41,8', '−0:01,2'], PUNKT = KOMMA.map(x => x.replace(',', '.'));
for (const l of ['de', 'fr', 'it', 'es', 'cs', 'hu']) { setzeZahlSprache(l); t('Komma: ' + l, alles(), KOMMA); }
for (const l of ['en', 'ja']) { setzeZahlSprache(l); t('Punkt: ' + l, alles(), PUNKT); }
t('ohne Tausenderzeichen', zahlText(1234.5), '1234.50');
t('was angezeigt wird, lässt sich in jeder Sprache wieder lesen', ['de', 'en'].map(l => { setzeZahlSprache(l); return zeitLesen(zeitText(83.5, true)); }), [83.5, 83.5]);
t('fest bleibt beim Punkt, für Vergleiche und Export', (setzeZahlSprache('de'), fest(1.5)), '1.50');

// Achse (C54)
t('42 bis 47', achse(42, 47), [42, 43, 44, 45, 46, 47]);
t('enge Spanne in Halben', achse(45.2, 46.9), [45, 45.5, 46, 46.5, 47]);
t('weite Spanne', achse(20.1, 61), [20, 30, 40, 50, 60, 70]);
t('Fünferschritte', achse(31, 54), [30, 35, 40, 45, 50, 55]);
t('alle gleich', achse(45, 45), [44.5, 45, 45.5]);
t('immer umschlossen, gleiche Schritte, höchstens fünf Felder', [[0, 0], [0, 0.2], [12.3, 98.7], [47.99, 48.01], [3, 190]].every(([a, b]) => { const l = achse(a, b), d = l[1] - l[0];
  return l[0] <= a && l.at(-1) >= b && l.length <= 6 && l.every((v, i) => !i || Math.abs(v - l[i - 1] - d) < 1e-9); }), true);
console.log(`${ok}/${n} bestanden`); process.exit(ok === n ? 0 : 1);
