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
// und Ring Gold, bi2 = umgekehrt), „s“ macht sie kleiner.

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
    code: "EUR", name: "Euro", sym: "€", minor: "ct", decimals: 2,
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
      { c: 200, cls: "bi2" }, { c: 100, cls: "bi1" },
      { c: 50, cls: "gold" }, { c: 20, cls: "gold" }, { c: 10, cls: "gold s" },
      { c: 5, cls: "copper" }, { c: 2, cls: "copper s" }, { c: 1, cls: "copper s" },
    ],
  },
  CHF: {
    code: "CHF", name: "Schweizer Franken", sym: "CHF", coinSym: "Fr.", minor: "Rp.", decimals: 2,
    // 9. Banknotenserie
    notes: [
      note(100000, "#7E4E9E"), note(20000, "#A0623A"), note(10000, "#3C7BC0"),
      note(5000, "#5DA54A", "#10300C"), note(2000, "#D2463C"), note(1000, "#E9B92F", "#3A2D0B"),
    ],
    coins: [
      { c: 500, cls: "silver" }, { c: 200, cls: "silver" }, { c: 100, cls: "silver s" },
      { c: 50, cls: "silver s" }, { c: 20, cls: "silver s" }, { c: 10, cls: "silver s" },
      { c: 5, cls: "gold s" },
    ],
  },
  GBP: {
    code: "GBP", name: "Britisches Pfund", sym: "£", minor: "p", decimals: 2,
    notes: [
      note(5000, "#C0393B"), note(2000, "#7B4F9E"), note(1000, "#D17A2B", "#4A2808"), note(500, "#3C9C9A", "#0E2E2D"),
    ],
    coins: [
      { c: 200, cls: "bi1" }, { c: 100, cls: "bi1 s" },
      { c: 50, cls: "silver" }, { c: 20, cls: "silver s" }, { c: 10, cls: "silver" },
      { c: 5, cls: "silver s" }, { c: 2, cls: "copper" }, { c: 1, cls: "copper s" },
    ],
  },
  USD: {
    code: "USD", name: "US-Dollar", sym: "$", minor: "¢", decimals: 2,
    // Alle Scheine grünlich-grau, mit dem leichten Farbton der neueren Serie.
    notes: [
      note(10000, "#8DB0B5", "#16292B"), note(5000, "#B59AA2", "#2E1C21"), note(2000, "#A9B08A", "#24281A"),
      note(1000, "#C4A47A", "#3A2A14"), note(500, "#A59AB2", "#241C2E"), note(200, "#86A07E", "#18261A"),
      note(100, "#7E9B78", "#16241A"),
    ],
    coins: [
      { c: 25, cls: "silver" }, { c: 10, cls: "silver s" }, { c: 5, cls: "silver" }, { c: 1, cls: "copper s" },
    ],
  },
  PLN: {
    code: "PLN", name: "Polnischer Złoty", sym: "zł", minor: "gr", decimals: 2,
    notes: [
      note(50000, "#8A7F86"), note(20000, "#D8B65A", "#3A2D0B"), note(10000, "#7A9A54", "#16260C"),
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
      note(500000, "#8E7F95"), note(200000, "#B0743E"), note(100000, "#9C5A8C"),
      note(50000, "#B0584A"), note(20000, "#D7893A", "#4A2808"), note(10000, "#4D9A8A", "#0E2E28"),
    ],
    coins: [
      { c: 5000, cls: "bi2" }, { c: 2000, cls: "gold" }, { c: 1000, cls: "copper" },
      { c: 500, cls: "silver" }, { c: 200, cls: "silver s" }, { c: 100, cls: "silver s" },
    ],
  },
  DKK: {
    code: "DKK", name: "Dänische Krone", sym: "kr.", coinSym: "kr", minor: "øre", decimals: 2,
    notes: [
      note(100000, "#C0504A"), note(50000, "#3C6FB0"), note(20000, "#5E9E55", "#10300C"),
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
      note(100000, "#8A7A6A"), note(50000, "#C0453F"), note(20000, "#5E9E55", "#10300C"),
      note(10000, "#3C7BC0"), note(5000, "#E0A23A", "#3A2D0B"), note(2000, "#8B5A9E"),
    ],
    coins: [
      { c: 1000, cls: "gold" }, { c: 500, cls: "gold" }, { c: 200, cls: "silver" }, { c: 100, cls: "silver s" },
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
      note(20000, "#7A8A78"), note(10000, "#9C4A7A"), note(5000, "#7E5A9E"),
      note(2000, "#9A6A44"), note(1000, "#3C6FB0"), note(500, "#C0453F"),
    ],
    coins: [
      { c: 200, cls: "bi2" }, { c: 100, cls: "bi1" }, { c: 50, cls: "silver" },
      { c: 20, cls: "gold" }, { c: 10, cls: "silver s" }, { c: 5, cls: "gold s" },
    ],
  },
};

export const CURRENCY_CODES = Object.keys(CURRENCIES);

/// Ältere Zählungen haben kein Währungsfeld: die waren alle in Euro.
export function getCurrency(code) {
  return CURRENCIES[code] || CURRENCIES.EUR;
}

const unit = (cur) => 10 ** cur.decimals;

/// Betrag in der kleinsten Einheit → „1.234,50 €“ (immer deutsche Schreibweise,
/// Währungszeichen hinten).
export function formatMoney(cur, minor) {
  const n = new Intl.NumberFormat("de-DE", {
    minimumFractionDigits: cur.decimals, maximumFractionDigits: cur.decimals,
  }).format(minor / unit(cur));
  return n + " " + cur.sym;
}

/// Für Tabellen: ohne Tausenderpunkt und ohne Zeichen, mit Dezimalkomma.
export function plainMoney(cur, minor) {
  return (minor / unit(cur)).toFixed(cur.decimals).replace(".", ",");
}

/// Name einer Stückelung: „20 €“, „50 ct“, „5 Fr.“, „20 Rp.“
export function denomName(cur, d) {
  if (d.c >= unit(cur) || !cur.minor) return d.c / unit(cur) + " " + (cur.coinSym || cur.sym);
  return d.c + " " + cur.minor;
}

/// Aufschrift auf dem Schein/der Münze in der Liste.
export function denomLabel(cur, d, isNote) {
  if (isNote) return String(d.c / unit(cur));
  const hasMinorCoins = cur.coins.some((x) => x.c < unit(cur));
  if (d.c >= unit(cur)) {
    const v = d.c / unit(cur);
    return hasMinorCoins && cur.decimals ? v + " " + (cur.coinSym || cur.sym) : String(v);
  }
  return String(d.c);
}

/// Text aus dem Nutzer → Betrag in der kleinsten Einheit.
export function parseMoney(cur, text) {
  const v = String(text).replace(/[^\d,.]/g, "").replace(/\./g, "").replace(",", ".");
  const n = parseFloat(v);
  return Number.isFinite(n) ? Math.min(99999999, Math.max(0, Math.round(n * unit(cur)))) : 0;
}

/// Betrag für das Eingabefeld (ohne Zeichen), leer bei 0.
export function moneyText(cur, minor) {
  return minor
    ? (minor / unit(cur)).toLocaleString("de-DE", { minimumFractionDigits: cur.decimals, maximumFractionDigits: cur.decimals })
    : "";
}

/// Rechnet einen Betrag um, wenn sich nur die Zahl der Nachkommastellen ändert
/// (z. B. Wechselgeld beim Umstellen von Euro auf Forint): 150,00 bleibt 150.
export function rescale(minor, from, to) {
  return Math.round(minor * 10 ** (to.decimals - from.decimals));
}
