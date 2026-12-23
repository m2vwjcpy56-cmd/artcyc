// Die Regeln, bei denen ein Fehler falsche Beträge oder verlorene Zählungen
// bedeutet. Aufruf: npm test (läuft auch vor jedem Build bei GitHub).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CURRENCIES, parseMoney, formatMoney, denomName, entryCurrency, entryDenoms, rollWord } from "../src/currencies.js";
import { mergeStates, needsWrite, fitCloud } from "../src/cloud.js";
import { buildCsv, buildText } from "../src/export.js";
import { withdrawal, difference, byMonth } from "../src/calc.js";
import { setLang, pickLang } from "../src/i18n.js";
import { EN } from "../src/en.js";

const now = Date.now();
const DAY = 86400000;
const entry = (at, total = 2000, more = {}) => ({ id: String(at), at, cur: "EUR", counts: { 2000: 1 }, total, notes: total, coins: 0, ...more });
const plain = (s) => s.replace(/\u00a0/g, " ");

test("Beträge: Punkt und Komma, je nach Tastatur", () => {
  const read = (code, list) => Object.fromEntries(list.map((t) => [t, parseMoney(CURRENCIES[code], t)]));
  assert.deepEqual(read("CHF", ["150.50", "150,50", "0.5", "1'234.50", "1,234.50", "1.234,50", "1.500", "1500", ""]), {
    "150.50": 15050, "150,50": 15050, "0.5": 50, "1'234.50": 123450, "1,234.50": 123450, "1.234,50": 123450, "1.500": 150000, 1500: 150000, "": 0,
  });
  // Aus einem Tausenderpunkt und einer Ziffer mehr oder weniger wird kein Komma.
  assert.deepEqual(read("EUR", ["1.5000", "1.500.50", "1.500,5", "1,500,50", "12.", "1.234.567"]), {
    "1.5000": 1500000, "1.500.50": 150050, "1.500,5": 150050, "1,500,50": 150050, "12.": 1200, "1.234.567": 123456700,
  });
  assert.equal(parseMoney(CURRENCIES.CZK, "1.250.000,50"), 125000050, "große Kassen in Kronen");
  assert.deepEqual(read("HUF", ["10.000", "150.00", "1500,50"]), { "10.000": 10000, "150.00": 150, "1500,50": 1501 });
});

test("Zusammenführen: nichts geht verloren, Gelöschtes bleibt gelöscht", () => {
  const a = { items: [entry(now), entry(now - 2)], tombstones: {} };
  const b = { items: [entry(now - 1), entry(now - 2)], tombstones: { [now]: now } };
  const merged = mergeStates(a, b);
  assert.deepEqual(merged.items.map((x) => x.at), [now - 1, now - 2]);
  assert.deepEqual(mergeStates(b, a), merged);
});

test("Zusammenführen: auf zwei Geräten bearbeitet, die spätere Fassung gilt", () => {
  const edit = (id, edited, old) => ({ ...entry(now - 5), id, edited, old });
  const a = { items: [edit("a", now - 2, ["x"]), entry(now)], tombstones: { x: now - 2 } };
  const b = { items: [edit("b", now - 1, ["x", "y"])], tombstones: { x: now - 1, y: now - 1 } };
  const merged = mergeStates(a, b);
  assert.deepEqual(merged.items.map((x) => x.id), [String(now), "b"]);
  assert.ok(merged.tombstones.a, "auch Geräte mit Version 1.2 löschen die andere");
  assert.deepEqual(mergeStates(b, a), merged);
  assert.deepEqual(mergeStates(merged, a).items, merged.items);
});

test("iCloud: nur schreiben, wenn dort etwas fehlt", () => {
  const items = [entry(now)];
  const cloud = { items, tombstones: { 1: now, 2: now } };
  assert.equal(needsWrite({ items, tombstones: { 2: now, 1: now } }, cloud), false, "andere Reihenfolge");
  assert.equal(needsWrite({ items: [], tombstones: {} }, { items: [], tombstones: {} }), false, "leeres neues Gerät");
  assert.equal(needsWrite({ items: [entry(now + 1), ...items], tombstones: {} }, cloud), true, "neue Zählung");
  assert.equal(needsWrite({ items: [], tombstones: { [now]: now } }, cloud), true, "neue Löschung");
  // Version 1.1 vergisst Löschungen nach 90 Tagen und schreibt sie jedes Mal weg.
  assert.equal(needsWrite({ items, tombstones: { 3: now - 100 * DAY } }, { items: [...items, entry(3)], tombstones: {} }), false, "alte Löschung");
});

test("iCloud: zu viel lässt die ältesten Zählungen weg", () => {
  const items = Array.from({ length: 12000 }, (_, i) => entry(now - i));
  const out = fitCloud({ items, tombstones: {} });
  assert.ok(out.items.length < items.length && JSON.stringify(out).length < 1000000);
  assert.equal(out.items[0].at, now);
  // Die alte Fassung einer Zählung nur dort löschen, wo auch die neue ankommt.
  items[0].old = ["neu"]; items[11999].old = ["alt"];
  assert.deepEqual(Object.keys(fitCloud({ items, tombstones: { neu: now, alt: now, weg: now } }).tombstones), ["neu", "weg"]);
});

test("Tabelle: Zahlen so, wie die Region sie liest", () => {
  const list = [entry(now, 125050, { cur: "CHF", counts: { 100000: 1, 20000: 1, 5000: 1, 50: 1 }, float: 5000 }), entry(1, 2000, { cur: undefined })];
  const last = (region, sep) => buildCsv(list, region).split("\r\n")[1].split(sep).slice(-8, -4);
  assert.deepEqual(last({ code: "DE", decimal: "," }, ";"), ["1250,50", "50,00", "1200,50", "CHF"]);
  assert.deepEqual(last({ code: "CH", decimal: "." }, ";"), ["1250.50", "50.00", "1200.50", "CHF"]);
  assert.deepEqual(last({ code: "GB", decimal: "." }, ","), ["1250.50", "50.00", "1200.50", "CHF"]);
  const rows = buildCsv(list).split("\r\n").filter(Boolean).map((r) => r.split(";").length);
  assert.equal(new Set(rows).size, 1);
});

test("Ältere, unbekannte und eingezogene Werte", () => {
  assert.equal(entryCurrency({}).code, "EUR");
  assert.equal(plain(formatMoney(entryCurrency({ cur: "JPY", dec: 0 }), 35000)), "35.000 JPY");
  // Der 1000-Kronen-Schein ist aus der Liste, alte Zählungen zeigen ihn weiter.
  const h = entry(now, 100000, { cur: "DKK", counts: { 100000: 1 } });
  assert.equal(entryDenoms(h).notes[0].c, 100000);
  assert.match(plain(buildText(h)), /1000 kr/);
});

test("Jede Währung: Stückelungen absteigend und ohne Doppelte", () => {
  for (const c of Object.values(CURRENCIES)) {
    const all = c.notes.concat(c.coins).map((d) => d.c);
    assert.deepEqual(all, [...new Set(all)].sort((a, b) => b - a), c.code);
  }
});

test("Tabelle: Name, Soll und Notiz stehen hinten und zerlegen keine Zeile", () => {
  const h = entry(now, 5000, { name: "Kasse; 1", note: '=1+1 "Test"\nzweite Zeile', expected: 5320, counts: { 5000: 1 } });
  const row = buildCsv([h]).split("\r\n")[1];
  assert.ok(row.endsWith(`;EUR;"Kasse; 1";53,20;-3,20;"'=1+1 ""Test"" / zweite Zeile"`), row);
});

test("Soll und Ist: verglichen werden die Einnahmen ohne Wechselgeld", () => {
  assert.equal(difference(entry(now, 25000, { float: 15000, expected: 10320 })), -320);
  assert.equal(difference(entry(now, 25000, { expected: 0 })), 25000);
  assert.equal(difference(entry(now, 25000)), null);
});

const eur = (counts, more) => {
  const of = (list) => list.reduce((s, d) => s + d.c * (counts[d.c] || 0), 0);
  const notes = of(CURRENCIES.EUR.notes), coins = of(CURRENCIES.EUR.coins);
  return entry(now, notes + coins, { counts, notes, coins, ...more });
};
const took = (w) => Object.fromEntries(w.rows.filter((r) => r.take).map((r) => [r.kind + r.d.c, r.take]));

test("Entnahme: genau das Wechselgeld bleibt, große Scheine zuerst", () => {
  const w = withdrawal(eur({ 10000: 1, 5000: 2, 2000: 5, 1000: 4, 200: 10, 50: 3 }, { float: 15000 }));
  assert.deepEqual([w.out, w.stay, w.over], [21150, 15000, 0]);
  assert.deepEqual(took(w), { note10000: 1, note5000: 2, note1000: 1, coin50: 3 });
  // Der 50er zuerst ginge nicht auf.
  assert.deepEqual(took(withdrawal(eur({ 5000: 1, 2000: 3 }, { float: 5000 }))), { note2000: 3 });
  // Geht es nicht auf, bleibt lieber zu viel drin.
  const odd = withdrawal(eur({ 5000: 3 }, { float: 6000 }));
  assert.deepEqual([odd.out, odd.stay, odd.over], [5000, 10000, 4000]);
  assert.equal(withdrawal(eur({ 5000: 1 }, { float: 5000 })), null);
  assert.equal(withdrawal(eur({ 5000: 1 })), null);
});

test("Entnahme: Rollen bleiben ganz und kommen zuletzt", () => {
  const h = eur({ 2000: 3, 200: 60 }, { rolls: { 200: 2 }, float: 10000 });
  assert.deepEqual(took(withdrawal(h)), { note2000: 3, coin200: 10 });
  assert.deepEqual(took(withdrawal({ ...h, float: 5000 })), { note2000: 3, coin200: 10, roll200: 1 });
});

test("Entnahme: immer so nah wie möglich und schnell genug", () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 300; i++) {
    const counts = {};
    [5000, 2000, 1000, 500, 200, 50].forEach((c) => { counts[c] = rnd(4); });
    const h = eur(counts, { float: 50 * (1 + rnd(300)) }), w = withdrawal(h);
    if (!w) continue;
    // Alle Möglichkeiten durchprobiert.
    let sums = new Set([0]);
    for (const [c, n] of Object.entries(counts)) sums = new Set([...sums].flatMap((s) => Array.from({ length: n + 1 }, (_, k) => s + k * c)));
    assert.equal(w.out, Math.max(...[...sums].filter((s) => s <= h.total - h.float)));
    assert.equal(w.rows.reduce((s, r) => s + r.take * r.value, 0), w.out);
  }
  const start = Date.now();
  withdrawal(eur({ 50000: 99999, 20000: 99999, 5000: 99999, 2000: 99999, 500: 99999, 200: 99999, 20: 99999, 5: 3 }, { float: 12347 }));
  assert.ok(Date.now() - start < 1000);
});

test("Entnahme: mit vielen losen Münzen und Rollen nicht vorschnell aufgeben", () => {
  // Beide Kassen gehen genau auf, mit weniger Versuchen fand die App es nicht.
  const chf = { cur: "CHF", float: 10000, rolls: { 500: 1, 20: 1, 10: 2 },
    counts: { 10000: 4, 5000: 5, 2000: 2, 1000: 1, 500: 4 + 25, 200: 12, 100: 3, 50: 12, 20: 24 + 50, 10: 24 + 100, 5: 19 } };
  const eu = eur({ 500: 11, 200: 1 + 50, 100: 2, 5: 32, 2: 16, 1: 27 }, { float: 2000, rolls: { 200: 2 } });
  for (const h of [chf, eu]) {
    h.total = Object.entries(h.counts).reduce((s, [c, n]) => s + c * n, 0);
    const w = withdrawal(h);
    assert.deepEqual([w.over, w.stay, w.sure], [0, h.float, true]);
  }
});

test("Verlauf nach Monaten: Summe ohne Wechselgeld, je Währung", () => {
  const day = (y, m, d) => new Date(y, m, d, 12).getTime();
  const g = byMonth([entry(day(2026, 11, 3), 25000, { float: 15000 }), entry(day(2026, 11, 1), 5000, { cur: "CHF" }), entry(day(2025, 11, 9), 700)]);
  assert.deepEqual(g.map((x) => [x.key, x.items.length, x.float, [...x.sums].map(([c, s]) => [c, s.sum])]),
    [[202611, 2, true, [["EUR", 10000], ["CHF", 5000]]], [202511, 1, false, [["EUR", 700]]]]);
});

test("Eingefügte Beträge mit „kr.“ und „Fr.“, Beutel in beiden Sprachen", () => {
  const { DKK, CHF, GBP } = CURRENCIES;
  for (const l of ["de", "en"]) {
    setLang(l);
    assert.equal(parseMoney(CHF, "Fr. 150"), 15000);
    assert.equal(parseMoney(CHF, "150.–"), 15000);
    // Was die App selbst schreibt, liest sie auch wieder.
    for (const cur of Object.values(CURRENCIES)) {
      for (const v of [5000, 20000, 123400]) assert.equal(parseMoney(cur, formatMoney(cur, v)), v, l + " " + cur.code);
    }
  }
  assert.deepEqual([rollWord(GBP, 1), rollWord(GBP, 2)], ["bag", "bags"]);
  setLang("de");
  assert.equal(parseMoney(DKK, "1.234,50 kr."), 123450);
  assert.deepEqual([rollWord(GBP, 0), rollWord(GBP, 2)], ["Beutel", "Beutel"]);
});

test("Englisch: Beträge und Eingabe", () => {
  setLang("en");
  try {
    assert.equal(plain(formatMoney(CURRENCIES.EUR, -123450)), "-€1,234.50");
    assert.equal(plain(formatMoney(CURRENCIES.CHF, 2000)), "CHF 20.00");
    assert.equal(plain(formatMoney(CURRENCIES.SEK, 2000)), "20.00 kr");
    assert.deepEqual([[2000, "EUR"], [50, "EUR"], [50, "GBP"], [50, "PLN"]].map(([c, k]) => denomName(CURRENCIES[k], { c })), ["€20", "50c", "50p", "50 gr"]);
    assert.deepEqual(["1,500", "1,500.50", "150.50", "150,50", "1.500"].map((x) => parseMoney(CURRENCIES.EUR, x)), [150000, 150050, 15050, 15050, 150]);
  } finally { setLang("de"); }
  assert.deepEqual([pickLang("auto", "de-CH"), pickLang("auto", "fr-FR"), pickLang("de", "en"), pickLang("auto", "")], ["de", "en", "de", "en"]);
});

test("Englisch: kein Text fehlt", () => {
  const read = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
  const used = new Set();
  for (const f of ["src/main.js", "src/export.js", "src/currencies.js"]) {
    const src = read(f);
    // Alle Texte im ersten Argument von t( … ), auch bei „t(x ? "a" : "b")“.
    for (const m of src.matchAll(/\bt\(/g)) {
      const rest = src.slice(m.index + 2);
      let depth = 0;
      for (const p of rest.matchAll(/"((?:[^"\\]|\\.)*)"|[(),]/g)) {
        if (p[1] !== undefined) used.add(p[1]);
        else if (p[0] === "(") depth++;
        else if (!depth) break;
        else if (p[0] === ")") depth--;
      }
    }
  }
  const html = read("index.html");
  for (const m of html.matchAll(/<[^>]*\sdata-t(?:\s[^>]*)?>([^<]*)/g)) if (m[1].trim()) used.add(m[1].trim());
  for (const m of html.matchAll(/<[^>]*\sdata-t[\s>][^>]*/g)) for (const a of m[0].matchAll(/(?:aria-label|placeholder)="([^"]*)"/g)) used.add(a[1]);
  for (const c of Object.values(CURRENCIES)) used.add(c.name);
  assert.deepEqual([...used].filter((x) => !(x in EN)), [], "fehlt in en.js");
  assert.deepEqual(Object.keys(EN).filter((x) => !used.has(x)), [], "steht unbenutzt in en.js");
  // Platzhalter wie {n} müssen in beiden Sprachen dieselben sein.
  const slots = (x) => (x.match(/\{\w+\}/g) || []).sort().join();
  assert.deepEqual(Object.entries(EN).filter(([de, en]) => slots(de) !== slots(en)), []);
});
