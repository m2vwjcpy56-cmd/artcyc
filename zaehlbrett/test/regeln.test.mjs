// Die Regeln, bei denen ein Fehler falsche Beträge oder verlorene Zählungen
// bedeutet. Aufruf: npm test (läuft auch vor jedem Build bei GitHub).
import { test } from "node:test";
import assert from "node:assert/strict";
import { CURRENCIES, parseMoney, formatMoney, entryCurrency, entryDenoms } from "../src/currencies.js";
import { mergeStates, needsWrite, fitCloud } from "../src/cloud.js";
import { buildCsv, buildText } from "../src/export.js";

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
    "1.5000": 1500000, "1.500.50": 150050, "1.500,5": 150050, "1,500,50": 150050, "12.": 1200, "1.234.567": 99999999,
  });
  assert.deepEqual(read("HUF", ["10.000", "150.00", "1500,50"]), { "10.000": 10000, "150.00": 150, "1500,50": 1501 });
});

test("Zusammenführen: nichts geht verloren, Gelöschtes bleibt gelöscht", () => {
  const a = { items: [entry(now), entry(now - 2)], tombstones: {} };
  const b = { items: [entry(now - 1), entry(now - 2)], tombstones: { [now]: now } };
  const merged = mergeStates(a, b);
  assert.deepEqual(merged.items.map((x) => x.at), [now - 1, now - 2]);
  assert.deepEqual(mergeStates(b, a), merged);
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
});

test("Tabelle: Zahlen so, wie die Region sie liest", () => {
  const list = [entry(now, 125050, { cur: "CHF", counts: { 100000: 1, 20000: 1, 5000: 1, 50: 1 }, float: 5000 }), entry(1, 2000, { cur: undefined })];
  const last = (region, sep) => buildCsv(list, region).split("\r\n")[1].split(sep).slice(-4);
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
