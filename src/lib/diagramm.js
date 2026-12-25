// Kurven und Säulen: was an ihnen zu rechnen ist, ohne Browser. Geprüft in docs/diagramm-test.mjs.

/**
 * Eine weiche Linie durch alle Punkte, die nie über einen Hoch- oder Tiefpunkt hinausschießt
 * (monotone kubische Interpolation). Eine Kurve, die über der Bestleistung liegt, zeigte ein Ergebnis,
 * das es nie gab. → `{ pfad, hoehe(x) }`, `hoehe` für den Punkt unter dem Finger.
 */
export function weicheLinie(punkte) {
  const n = punkte.length, f = (v) => Math.round(v * 100) / 100;
  if (!n) return { pfad: '', hoehe: () => 0 };
  const dx = [], steig = [];
  for (let i = 0; i < n - 1; i++) { dx.push(punkte[i + 1].x - punkte[i].x || 1); steig.push((punkte[i + 1].y - punkte[i].y) / dx[i]); }
  const m = punkte.map((_, i) => {
    if (n < 2) return 0;
    if (i === 0) return steig[0];
    if (i === n - 1) return steig[n - 2];
    const a = steig[i - 1], b = steig[i];
    if (a * b <= 0) return 0;
    const w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1];
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  const griff = (i) => [punkte[i].y + m[i] * dx[i] / 3, punkte[i + 1].y - m[i + 1] * dx[i] / 3];
  let pfad = `M${f(punkte[0].x)},${f(punkte[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const [a, b] = griff(i), p = punkte[i], q = punkte[i + 1];
    pfad += ` C${f(p.x + dx[i] / 3)},${f(a)} ${f(q.x - dx[i] / 3)},${f(b)} ${f(q.x)},${f(q.y)}`;
  }
  return { pfad, hoehe: (x) => {
    if (x <= punkte[0].x) return punkte[0].y;
    const i = punkte.findIndex((p, k) => k < n - 1 && x <= punkte[k + 1].x);
    if (i < 0) return punkte[n - 1].y;
    const t = (x - punkte[i].x) / dx[i], s = 1 - t, [a, b] = griff(i);
    return s * s * s * punkte[i].y + 3 * s * s * t * a + 3 * s * t * t * b + t * t * t * punkte[i + 1].y;
  } };
}

/**
 * Was unter den Säulen steht (Bauvorlage 12.6): bis neun jede mit ihrem Tag („28.11.“), ab zehn nur das
 * Jahr unter der ersten Säule jedes Jahres. Neun Tage passen in 311 Breite, der zehnte stieße an.
 */
export function saeulenText(daten) {
  const tage = daten.map(d => String(d || ''));
  if (tage.length <= 9) return tage.map(d => (/^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' : ''));
  return tage.map((d, i) => (d.slice(0, 4) && d.slice(0, 4) !== (tage[i - 1] || '').slice(0, 4) ? d.slice(0, 4) : ''));
}

/** Drei Hilfslinien über den Daten: rund, gleich weit auseinander, und keine Zahl liegt außerhalb. */
export function dreiLinien(min, max) {
  const spanne = Math.max(max - min, 0.01);
  for (const s of [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500]) {
    if (s * 2 < spanne) continue;
    const von = Math.floor(min / s + 1e-9) * s;
    if (von + 2 * s >= max - 1e-9) return [von, von + s, von + 2 * s].map(v => Math.round(v * 100) / 100);
  }
  return [min, (min + max) / 2, max];
}

/**
 * Die Achse einer Quoten-Kurve, `[unten, oben]` in Prozent. Fest 0 bis 100 ließ selbst 16 Punkte
 * Unterschied wie eine gerade Linie aussehen, deshalb liegt sie eng an den Werten: auf Zehner gerundet
 * und mindestens 30 Punkte hoch, damit fast gleiche Werte kein Zickzack werden.
 */
export function quotenAchse(werte) {
  const MIN = 30, kleinster = Math.min(...werte), groesster = Math.max(...werte);
  let lo = kleinster - 5, hi = groesster + 5;
  if (hi - lo < MIN) { const mitte = (kleinster + groesster) / 2; lo = mitte - MIN / 2; hi = mitte + MIN / 2; }
  lo = Math.max(0, Math.floor(lo / 10) * 10);
  hi = Math.min(100, Math.ceil(hi / 10) * 10);
  if (hi - lo < MIN) { if (lo <= 0) hi = Math.min(100, MIN); else lo = Math.max(0, hi - MIN); }
  return [lo, hi];
}
