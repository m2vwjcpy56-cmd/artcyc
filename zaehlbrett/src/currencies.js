// Währungen mit ihren Scheinen und Münzen.
//
// `c` ist der Wert in der kleinsten Einheit, mit der gerechnet wird: Cent,
// Rappen, Pence … Beim Forint gibt es keine Untereinheit mehr (decimals 0),
// dort ist `c` direkt der Betrag in Forint.
//
// Scheine: `color` ist der Grundton des echten Scheins, `hi`/`lo` hellerer
// Mittelgrund und dunklerer Rand für den Verlauf, `ink` setzt die Ziffer
// dunkel, wo Weiß auf hellem Grund zu schwach stünde.
// Münzen: `cls` ist die Metallfarbe (gold, copper, silver, bi1 = innen Silber
// und Ring Gold, bi2 = umgekehrt, bi3 = innen Gold und Ring Kupfer), „s“ macht
// sie kleiner. `roll` ist die Stückzahl einer vollen Rolle, wie Banken sie
// ausgeben. Nur wo sie einheitlich ist: Euro, Franken, Dollar. In Großbritannien
// sind es Beutel (`bags`). Beim Fünfliber gibt es Rollen zu 25 und zu 50.
//
// `en` ist die englische Schreibweise, wo sie abweicht: „€20“, „50p“.

import { t, lang, locale, decimalSign } from "./i18n.js";

// Hilfsfunktion: Schein mit aus einem Grundton abgeleitetem Verlauf.
function note(c, color, ink) {
  const mix = (hex, target, amt) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (target - v) * amt));
    return "#" + ch.map((v) => v.toString(16).padStart(2, "0")).join("");
  };
  const d = { c, color, hi: mix(color, 255, 0.35), lo: mix(color, 0, 0.28) };
  if (ink) d.ink = ink;
  return d;
}

export const CURRENCIES = {
  EUR: {
    code: "EUR", name: "Euro", sym: "€", minor: "ct", decimals: 2, en: { pre: "€", minor: "c" },
    // Europa-Serie, beim 500er die erste Serie. Farben von Hand abgestimmt.
    notes: [
      { c: 50000, color: "#8C5AA5", hi: "#B28ACA", lo: "#62407A" },
      { c: 20000, color: "#D4A73A", hi: "#EDCF7A", lo: "#A67E22", ink: "#3A2D0B" },
      { c: 10000, color: "#57A04C", hi: "#8CC77B", lo: "#3B7A35", ink: "#11300E" },
      { c: 5000,  color: "#E5852B", hi: "#F4B064", lo: "#B8611A", ink: "#4A2808" },
      { c: 2000,  color: "#3E77BF", hi: "#7FA9DC", lo: "#2A5590" },
      { c: 1000,  color: "#C84C4A", hi: "#E8857B", lo: "#9E3533" },
      { c: 500,   color: "#8D9A93", hi: "#B6C0B9", lo: "#67736C", ink: "#1C211E" },
    ],
    coins: [
      { c: 200, cls: "bi2", roll: 25 }, { c: 100, cls: "bi1", roll: 25 },
      { c: 50, cls: "gold", roll: 40 }, { c: 20, cls: "gold", roll: 40 }, { c: 10, cls: "gold s", roll: 40 },
      { c: 5, cls: "copper", roll: 50 }, { c: 2, cls: "copper s", roll: 50 }, { c: 1, cls: "copper s", roll: 50 },
    ],
  },
  CHF: {
    code: "CHF", name: "Schweizer Franken", sym: "CHF", coinSym: "Fr.", minor: "Rp.", decimals: 2, en: { pre: "CHF\u00a0" },
    // 9. Banknotenserie
    notes: [
      note(100000, "#7E4E9E"), note(20000, "#A0623A"), note(10000, "#3C7BC0"),
      note(5000, "#5DA54A", "#10300C"), note(2000, "#D2463C"), note(1000, "#E9B92F", "#3A2D0B"),
    ],
    coins: [
      { c: 500, cls: "silver", roll: 25 }, { c: 200, cls: "silver", roll: 50 }, { c: 100, cls: "silver s", roll: 50 },
      { c: 50, cls: "silver s", roll: 50 }, { c: 20, cls: "silver s", roll: 50 }, { c: 10, cls: "silver s", roll: 50 },
      { c: 5, cls: "gold s", roll: 50 },
    ],
  },
  GBP: {
    code: "GBP", name: "Britisches Pfund", sym: "£", minor: "p", decimals: 2, bags: true, en: { pre: "£", minor: "p" },
    notes: [
      note(5000, "#C0393B"), note(2000, "#7B4F9E"), note(1000, "#D17A2B", "#4A2808"), note(500, "#3C9C9A", "#0E2E2D"),
    ],
    coins: [
      { c: 200, cls: "bi1", roll: 10 }, { c: 100, cls: "bi1 s", roll: 20 },
      { c: 50, cls: "silver", roll: 20 }, { c: 20, cls: "silver s", roll: 50 }, { c: 10, cls: "silver", roll: 50 },
      { c: 5, cls: "silver s", roll: 100 }, { c: 2, cls: "copper", roll: 50 }, { c: 1, cls: "copper s", roll: 100 },
    ],
  },
  USD: {
    code: "USD", name: "US-Dollar", sym: "$", minor: "¢", decimals: 2, en: { pre: "$", minor: "¢" },
    // Alle Scheine grünlich-grau, mit dem leichten Farbton der neueren Serie.
    notes: [
      note(10000, "#8DB0B5", "#16292B"), note(5000, "#B59AA2", "#2E1C21"), note(2000, "#A9B08A", "#24281A"),
      note(1000, "#C4A47A", "#3A2A14"), note(500, "#A59AB2", "#241C2E"), note(200, "#86A07E", "#18261A"),
      note(100, "#7E9B78", "#16241A"),
    ],
    coins: [
      { c: 25, cls: "silver", roll: 40 }, { c: 10, cls: "silver s", roll: 50 }, { c: 5, cls: "silver", roll: 40 }, { c: 1, cls: "copper s", roll: 50 },
    ],
  },
  PLN: {
    code: "PLN", name: "Polnischer Złoty", sym: "zł", minor: "gr", decimals: 2,
    notes: [
      note(50000, "#8A7F86", "#1F191C"), note(20000, "#D8B65A", "#3A2D0B"), note(10000, "#7A9A54", "#16260C"),
      note(5000, "#4A73B8"), note(2000, "#8B5A9E"), note(1000, "#A0553F"),
    ],
    coins: [
      { c: 500, cls: "bi2" }, { c: 200, cls: "bi1" }, { c: 100, cls: "silver" },
      { c: 50, cls: "silver" }, { c: 20, cls: "silver s" }, { c: 10, cls: "silver s" },
      { c: 5, cls: "gold" }, { c: 2, cls: "gold s" }, { c: 1, cls: "gold s" },
    ],
  },
  CZK: {
    code: "CZK", name: "Tschechische Krone", sym: "Kč", minor: "h", decimals: 2,
    notes: [
      note(500000, "#8E7F95", "#221A27"), note(200000, "#7F8A4E", "#1E240C"), note(100000, "#9C5A8C"),
      note(50000, "#B0584A"), note(20000, "#D7893A", "#4A2808"), note(10000, "#4D9A8A", "#0E2E28"),
    ],
    coins: [
      { c: 5000, cls: "bi3" }, { c: 2000, cls: "gold" }, { c: 1000, cls: "copper" },
      { c: 500, cls: "silver" }, { c: 200, cls: "silver s" }, { c: 100, cls: "silver s" },
    ],
  },
  DKK: {
    code: "DKK", name: "Dänische Krone", sym: "kr.", coinSym: "kr", minor: "øre", decimals: 2,
    // Der 1000er ist seit dem 31.05.2025 kein Zahlungsmittel mehr.
    notes: [
      note(50000, "#3C6FB0"), note(20000, "#5E9E55", "#10300C"),
      note(10000, "#D9853A", "#4A2808"), note(5000, "#7B5A9E"),
    ],
    coins: [
      { c: 2000, cls: "gold" }, { c: 1000, cls: "gold s" }, { c: 500, cls: "silver" },
      { c: 200, cls: "silver" }, { c: 100, cls: "silver s" }, { c: 50, cls: "copper s" },
    ],
  },
  SEK: {
    code: "SEK", name: "Schwedische Krone", sym: "kr", minor: "öre", decimals: 2,
    notes: [
      note(100000, "#8A7A6A", "#241C14"), note(50000, "#C0453F"), note(20000, "#5E9E55", "#10300C"),
      note(10000, "#3C7BC0"), note(5000, "#E0A23A", "#3A2D0B"), note(2000, "#8B5A9E"),
    ],
    coins: [
      { c: 1000, cls: "gold" }, { c: 500, cls: "gold" }, { c: 200, cls: "copper" }, { c: 100, cls: "copper s" },
    ],
  },
  NOK: {
    code: "NOK", name: "Norwegische Krone", sym: "kr", minor: "øre", decimals: 2,
    notes: [
      note(100000, "#7E4E9E"), note(50000, "#A0703A"), note(20000, "#3C6FB0"),
      note(10000, "#D0513C"), note(5000, "#5E9E55", "#10300C"),
    ],
    coins: [
      { c: 2000, cls: "gold" }, { c: 1000, cls: "gold s" }, { c: 500, cls: "silver" }, { c: 100, cls: "silver s" },
    ],
  },
  HUF: {
    code: "HUF", name: "Ungarischer Forint", sym: "Ft", minor: null, decimals: 0,
    notes: [
      note(20000, "#7A8A78", "#161E15"), note(10000, "#9C4A7A"), note(5000, "#7E5A9E"),
      note(2000, "#9A6A44"), note(1000, "#3C6FB0"), note(500, "#C0453F"),
    ],
    coins: [
      { c: 200, cls: "bi1" }, { c: 100, cls: "bi2" }, { c: 50, cls: "silver" },
      { c: 20, cls: "gold" }, { c: 10, cls: "silver s" }, { c: 5, cls: "gold s" },
    ],
  },
};

export const CURRENCY_CODES = Object.keys(CURRENCIES);

/// Für die Einstellungen: im Zweifel Euro.
export function getCurrency(code) {
  return CURRENCIES[code] || CURRENCIES.EUR;
}

/// Währung einer gespeicherten Zählung. Ältere haben kein Feld, die waren alle
/// in Euro. Eine Währung, die diese Version noch nicht kennt (über iCloud von
/// einem neueren Gerät), steht mit ihrem Kürzel da und nicht als Euro.
export function entryCurrency(h) {
  if (!h.cur) return CURRENCIES.EUR;
  return CURRENCIES[h.cur] || {
    code: h.cur, name: h.cur, sym: h.cur, minor: null,
    decimals: Number.isInteger(h.dec) ? h.dec : 2, notes: [], coins: [], unknown: true,
  };
}

/// Scheine und Münzen einer Zählung. Stückelungen, die die Liste nicht (mehr)
/// kennt, kommen dazu, damit Zeilen und Summe immer zusammenpassen.
export function entryDenoms(h) {
  const cur = entryCurrency(h);
  const known = new Set(cur.notes.concat(cur.coins).map((d) => d.c));
  const extra = Object.keys(h.counts || {}).map(Number)
    .filter((c) => c > 0 && h.counts[c] && !known.has(c)).map((c) => ({ c }));
  if (!extra.length) return { notes: cur.notes, coins: cur.coins };
  const from = cur.notes.length ? cur.notes[cur.notes.length - 1].c : Infinity;
  const add = (list, more) => list.concat(more).sort((a, b) => b.c - a.c);
  return {
    notes: add(cur.notes, extra.filter((d) => d.c >= from)),
    coins: add(cur.coins, extra.filter((d) => d.c < from)),
  };
}

const unit = (cur) => 10 ** cur.decimals;

/// Englisch steht das Zeichen vorn, wo es dort üblich ist: „€20“, „CHF 20“.
const pre = (cur) => (lang === "en" && cur.en && cur.en.pre) || "";

/// Betrag in der kleinsten Einheit → „1.234,50 €“, englisch „€1,234.50“.
export function formatMoney(cur, minor) {
  const value = number(cur.decimals).format(Math.abs(minor) / unit(cur));
  return (minor < 0 ? "-" : "") + (pre(cur) ? pre(cur) + value : value + "\u00a0" + cur.sym);
}
// Einen Formatierer anzulegen ist teuer, bei langem Verlauf sind es Hunderte.
const formatters = {};
const number = (decimals) => (formatters[lang + decimals] ||= new Intl.NumberFormat(locale(), {
  minimumFractionDigits: decimals, maximumFractionDigits: decimals,
}));

/// Das Zeichen, wenn es in der gewählten Sprache vor dem Betrag steht, sonst "".
export const symbolFirst = (cur) => pre(cur).trim();

/// Für Tabellen: ohne Tausenderpunkt und ohne Zeichen.
export function plainMoney(cur, minor, sign = decimalSign()) {
  return (minor / unit(cur)).toFixed(cur.decimals).replace(".", sign);
}

/// Name einer Stückelung: „20 €“, „50 ct“, „5 Fr.“, englisch „€20“, „50c“.
export function denomName(cur, d) {
  if (d.c >= unit(cur) || !cur.minor) {
    const v = d.c / unit(cur);
    return pre(cur) ? pre(cur) + v : v + " " + (cur.coinSym || cur.sym);
  }
  return lang === "en" && cur.en && cur.en.minor ? d.c + cur.en.minor : d.c + " " + cur.minor;
}

/// „Rolle“ oder „Beutel“, je nach Land.
export const rollWord = (cur, n = 1) => {
  if (!cur.bags) return t(n === 1 ? "Rolle" : "Rollen");
  // Auf Deutsch heißen einer und mehrere gleich.
  return lang === "de" || n === 1 ? t("Beutel") : t("Beutel (Mehrzahl)");
};

/// Aufschrift auf dem Schein/der Münze in der Liste.
export function denomLabel(cur, d, isNote) {
  if (isNote) return String(d.c / unit(cur));
  const hasMinorCoins = cur.coins.some((x) => x.c < unit(cur));
  if (d.c >= unit(cur)) {
    const v = d.c / unit(cur);
    if (!hasMinorCoins || !cur.decimals) return String(v);
    // „CHF 5“ passt auf keine Münze.
    return pre(cur).length === 1 ? pre(cur) + v : v + " " + (cur.coinSym || cur.sym);
  }
  return String(d.c);
}

// Zehn Milliarden: mehr als jede Kasse, aber noch genau zu rechnen.
const MAX_MONEY = 999999999999;

/// Text aus dem Nutzer → Betrag in der kleinsten Einheit.
///
/// Die Zahlentastatur zeigt je nach Region des iPhones Komma oder Punkt (Schweiz,
/// Großbritannien, USA). „150.50“ muss deshalb dasselbe sein wie „150,50“, aber
/// „1.500“ bleibt eintausendfünfhundert. Allein stehende oder mehrfache Zeichen
/// zählen deshalb nur mit ein oder zwei Ziffern dahinter als Komma. Auf Englisch
/// ist es umgekehrt: dort ist „1,500“ eintausendfünfhundert. Der Punkt von „kr.“
/// und „Fr.“ gehört zum Wort: eingefügt wären aus „200,50 kr.“ sonst 20.050.
export function parseMoney(cur, text) {
  const s = String(text).replace(/\p{L}+\.?/gu, "").replace(/[^\d,.]/g, "");
  const at = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  const after = s.length - at - 1;
  const mixed = s.includes(",") && s.includes(".");
  const once = s.indexOf(s[at]) === at;
  const isDecimal = at >= 0 && (mixed || (once && (s[at] === decimalSign() || after < 3)) || after === 1 || after === 2);
  const digits = (t) => t.replace(/\D/g, "");
  const n = parseFloat(isDecimal ? digits(s.slice(0, at)) + "." + digits(s.slice(at)) : digits(s));
  return Number.isFinite(n) ? Math.min(MAX_MONEY, Math.max(0, Math.round(n * unit(cur)))) : 0;
}

/// Betrag für das Eingabefeld (ohne Zeichen), leer bei 0.
export function moneyText(cur, minor) {
  return minor ? number(cur.decimals).format(minor / unit(cur)) : "";
}
