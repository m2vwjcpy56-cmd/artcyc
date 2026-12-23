// node docs/zahl-test.mjs — Runden und Schreiben von Zahlen in der Anzeige
import { runde, fest, anzahlText } from '../src/lib/zahl.js';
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
console.log(`${ok}/${n} bestanden`); process.exit(ok === n ? 0 : 1);
