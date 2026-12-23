// Rechenregeln ohne Oberfläche: Entnahme, Soll-Ist-Vergleich, Monatssummen.
import { entryCurrency, entryDenoms } from "./currencies.js";

/// Einnahmen einer Zählung: Gesamtsumme ohne das Wechselgeld.
export const takings = (h) => h.total - (h.float || 0);

/// Ist minus Soll. Verglichen werden die Einnahmen, denn der Tagesabschluss der
/// Kasse kennt das Wechselgeld nicht. Ohne Wechselgeld ist das die Gesamtsumme. `null`: kein Soll.
export const difference = (h) => (Number.isFinite(h.expected) ? takings(h) - h.expected : null);

/// Woraus eine Zählung besteht: Scheine, lose Münzen, volle Rollen. In `counts`
/// stecken die Münzen aus den Rollen mit drin, `rolls` sagt, wie viele es sind.
export function pieces(h) {
  const { notes, coins } = entryDenoms(h);
  const counts = h.counts || {}, rolls = h.rolls || {};
  const inRolls = (d) => (d.roll ? (rolls[d.c] || 0) * d.roll : 0);
  return [
    ...notes.map((d) => ({ kind: "note", d, value: d.c, n: counts[d.c] || 0 })),
    ...coins.map((d) => ({ kind: "coin", d, value: d.c, n: Math.max(0, (counts[d.c] || 0) - inRolls(d)) })),
    ...coins.filter((d) => d.roll).map((d) => ({ kind: "roll", d, value: d.c * d.roll, n: rolls[d.c] || 0 })),
  ].filter((p) => p.n > 0);
}

/// Was man herausnimmt, damit genau das Wechselgeld in der Kasse bleibt.
///
/// Große Scheine zuerst, dann kleine, dann lose Münzen und erst zuletzt Rollen:
/// So bleibt das Kleingeld für den nächsten Tag in der Kasse. Geht es nicht
/// genau auf, bleibt so wenig wie möglich zu viel drin (`over`), nie zu wenig.
export function withdrawal(h) {
  const out = takings(h);
  if (!h.float || out <= 0) return null;
  const list = pieces(h);
  const { take, rest, sure } = pick(list, out);
  return {
    rows: list.map((p, i) => ({ ...p, take: take[i] || 0, stay: p.n - (take[i] || 0) })),
    // `sure`: Es ist wirklich nicht genauer möglich, nicht nur nichts gefunden.
    out: out - rest, stay: h.float + rest, over: rest, sure,
  };
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
// Die Grenze schützt vor Zahlen, bei denen das Suchen ewig dauern würde. 40000
// waren zu wenig: Mit vielen losen Münzen und Rollen hieß es dann manchmal, das
// Wechselgeld gehe nicht genau auf, obwohl es ging.
const MAX_STEPS = 300000;

/// Sucht der Reihe nach möglichst viele Stücke, die zusammen `target` ergeben.
function pick(list, target) {
  const sum = [0], div = [0];
  for (let i = list.length - 1; i >= 0; i--) {
    sum.unshift(sum[0] + list[i].value * list[i].n);
    div.unshift(gcd(list[i].value, div[0]));
  }
  let best = { rest: target, take: [] }, steps = 0;
  const seen = new Set();
  const take = [];
  const go = (i, rest) => {
    if (rest < best.rest) best = { rest, take: take.slice(0, i) };
    if (!rest || i === list.length || steps++ > MAX_STEPS) return !rest;
    // Näher als dieser Rest kommt man mit den übrigen Stücken nicht heran.
    if (Math.max(rest - sum[i], rest % div[i]) >= best.rest) return false;
    const key = i + ":" + rest;
    if (seen.has(key)) return false;
    seen.add(key);
    for (let k = Math.min(list[i].n, Math.floor(rest / list[i].value)); k >= 0; k--) {
      take[i] = k;
      if (go(i + 1, rest - k * list[i].value)) return true;
      if (steps > MAX_STEPS) return false;
    }
    return false;
  };
  go(0, target);
  return { ...best, sure: steps <= MAX_STEPS };
}

export const monthKey = (at) => {
  const d = new Date(at);
  return d.getFullYear() * 100 + d.getMonth();
};

/// Der Verlauf nach Monaten, der neueste zuerst. Summiert werden die Einnahmen:
/// Das Wechselgeld liegt jeden Tag in der Kasse und zählte sonst jedes Mal mit.
export function byMonth(history) {
  const groups = new Map();
  for (const h of history) {
    const key = monthKey(h.at);
    if (!groups.has(key)) groups.set(key, { key, at: h.at, items: [], sums: new Map(), float: false });
    const g = groups.get(key), cur = entryCurrency(h);
    g.items.push(h);
    g.float ||= !!h.float;
    g.sums.set(cur.code, { cur, sum: (g.sums.get(cur.code)?.sum || 0) + takings(h) });
  }
  return [...groups.values()].sort((a, b) => b.key - a.key);
}
