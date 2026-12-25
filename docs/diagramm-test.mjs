// node docs/diagramm-test.mjs — Kurven und Säulen, ohne Browser.
import { weicheLinie, saeulenText, dreiLinien, quotenAchse } from '../src/lib/diagramm.js';
let ok = 0, n = 0; const t = (name, ist, soll) => { n++; const a = JSON.stringify(ist), b = JSON.stringify(soll); if (a === b) ok++; else console.log('FALSCH', name, '→', a, 'statt', b); };

// Die Linie geht durch jeden Punkt und nie über die höchste oder tiefste Zahl hinaus
const p = [115.3, 124.32, 118.2, 122.6, 117.9, 118, 122.5, 123.8].map((y, i) => ({ x: i * 40, y }));
const l = weicheLinie(p), alle = Array.from({ length: 281 }, (_, x) => l.hoehe(x));
t('durch jeden Punkt', p.map(q => Math.round(l.hoehe(q.x) * 100) / 100), p.map(q => q.y));
t('nie über die Bestleistung, nie unter das schlechteste', [Math.max(...alle) <= 124.32 + 1e-9, Math.min(...alle) >= 115.3 - 1e-9], [true, true]);
t('zwischen zwei Punkten bleibt sie zwischen ihnen', p.slice(1).every((q, i) => [10, 20, 30].every(d => { const y = l.hoehe(i * 40 + d), a = p[i].y; return y >= Math.min(a, q.y) - 1e-9 && y <= Math.max(a, q.y) + 1e-9; })), true);
t('außerhalb gilt der Rand', [l.hoehe(-5), l.hoehe(999)], [115.3, 123.8]);
t('zwei Punkte: eine Gerade', [weicheLinie([{ x: 0, y: 0 }, { x: 10, y: 10 }]).hoehe(5), weicheLinie([{ x: 0, y: 1 }]).pfad, weicheLinie([]).pfad], [5, 'M0,1', '']);

// Unter den Säulen
const tage = (k) => Array.from({ length: k }, (_, i) => `202${i < 1 ? 5 : 6}-0${1 + (i % 9)}-07`);
t('bis neun: jede mit ihrem Tag', saeulenText(tage(9)), ['07.01.', '07.02.', '07.03.', '07.04.', '07.05.', '07.06.', '07.07.', '07.08.', '07.09.']);
t('ab zehn: nur das Jahr unter seiner ersten Säule', saeulenText(tage(11)), ['2025', '2026', '', '', '', '', '', '', '', '', '']);
t('ohne Datum bleibt es leer', [saeulenText([null, '']), saeulenText([])], [['', ''], []]);

// Drei Hilfslinien
t('wie im Bild: 115, 120, 125', dreiLinien(115.3, 124.32), [115, 120, 125]);
t('eng beieinander', dreiLinien(123.1, 123.25), [123.1, 123.2, 123.3]);
t('nur ein Wert', dreiLinien(50, 50).length, 3);
for (const [a, b] of [[115.3, 124.32], [98.01, 187.25], [123.19, 123.7], [0, 9.2], [119.9, 120.1], [40, 190], [150, 150], [7.99, 12.01]]) {
  const g = dreiLinien(a, b); t(`${a} bis ${b} liegt drin`, [g.length, g[0] <= a, g[2] >= b, Math.abs(g[1] - g[0] - (g[2] - g[1])) < 0.011], [3, true, true, true]);
}
t('Quoten-Achse: Zehner, mindestens 30 Punkte, nie über 0 und 100 hinaus', [[62, 78], [50, 50], [3, 8], [97, 100], [0, 100], [13, 75]].map(quotenAchse), [[50, 90], [30, 70], [0, 30], [70, 100], [0, 100], [0, 80]]);
console.log(ok + '/' + n); if (ok !== n) process.exit(1);
