import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./style.css";
import { Preferences } from "@capacitor/preferences";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  initCloud, cloudEnabled, cloudAvailable, cloudSignedIn, setCloudWanted,
  cloudRead, cloudWrite, onCloudChange, mergeStates, sameState, needsWrite, fitCloud,
} from "./cloud.js";
import { buildCsv, buildText, buildPdf, dateText, csvFileName, shareFile, shareText, cleanExports } from "./export.js";
import {
  CURRENCIES, CURRENCY_CODES, getCurrency, entryCurrency, entryDenoms, formatMoney, denomName as curDenomName, denomLabel,
  parseMoney, moneyText, plainMoney, rollWord, symbolFirst,
} from "./currencies.js";
import { takings, difference, withdrawal, byMonth, monthKey, pieces } from "./calc.js";
import { t, lang, locale, setLang, pickLang, translatePage } from "./i18n.js";

// Eigenes kleines Plugin (MainViewController.swift): stellt das ganze Fenster
// auf Hell/Dunkel, damit auch Statusleiste und Tastatur mitziehen.
const Appearance = registerPlugin("Appearance");
const Confirm = registerPlugin("Confirm");
const Review = registerPlugin("Review");
const Region = registerPlugin("Region");

// Die laufende Zählung. Bis 1.2 lagen unter v1 nur die Stückzahlen.
const DRAFT_KEY = "zaehlbrett.draft.v2";
const OLD_DRAFT_KEY = "zaehlbrett.draft.v1";
const HIST_KEY = "zaehlbrett.history.v1";
// Gelöschte Einträge müssen gelöscht bleiben, sonst holt der Abgleich sie zurück.
const TOMB_KEY = "zaehlbrett.tombstones.v1";
const SETTINGS_KEY = "zaehlbrett.settings.v1";
// Kopie der Darstellung im localStorage: der ist sofort lesbar, so blitzt beim
// Start nicht kurz die falsche Farbe auf.
const THEME_KEY = "zaehlbrett.theme";
// Wie oft schon gespeichert wurde – für die Bitte um eine Bewertung.
const SAVES_KEY = "zaehlbrett.saves.v1";
// Dasselbe für die Sprache.
const LANG_KEY = "zaehlbrett.lang";
const DEFAULT_SETTINGS = { float: 0, cloud: true, haptics: true, theme: "auto", lang: "auto", currency: "EUR", rolls: false, hidden: {} };

// Die Währung auf dem Zählbrett. Meist die aus den Einstellungen (`home()`), beim
// Bearbeiten einer gespeicherten Zählung deren eigene.
let cur = CURRENCIES.EUR;
const home = () => getCurrency(settings.currency);
const fmt = (minor, c = cur) => formatMoney(c, minor);
const denomName = (d, c = cur) => curDenomName(c, d);
const $ = (id) => document.getElementById(id);
const isNative = Capacitor.isNativePlatform();

// ---- Speicher: auf dem iPhone über Preferences (UserDefaults), im Browser localStorage ----
async function load(key, fallback) {
  const { value } = await Preferences.get({ key }).catch(() => ({}));
  if (!value) return fallback;
  try {
    const data = JSON.parse(value);
    // „null“ oder eine Liste statt eines Objekts würde die App lahmlegen.
    if (typeof data === typeof fallback && data !== null && Array.isArray(data) === Array.isArray(fallback)) return data;
  } catch (e) { /* unten sichern */ }
  // Nicht lesbar: das Original aufheben, bevor das nächste Speichern es ersetzt.
  Preferences.set({ key: key + ".defekt", value }).catch(() => {});
  return fallback;
}
function save(key, data) {
  Preferences.set({ key, value: JSON.stringify(data) }).catch(() => {});
}
function tap(style = ImpactStyle.Light) {
  if (isNative && settings.haptics) Haptics.impact({ style }).catch(() => {});
}

let settings = { ...DEFAULT_SETTINGS };
/// Was gerade auf dem Zählbrett liegt. `counts` sind Scheine und lose Münzen,
/// `rolls` volle Münzrollen. `expected` ist das Soll laut Kasse, null = keins.
const emptyBoard = () => ({ counts: {}, rolls: {}, name: "", note: "", expected: null });
let board = emptyBoard();
/// Gespeicherte Zählung, die gerade bearbeitet wird: { id, at, float, old, from, parked }.
/// `from` ist sie im Zustand davor, `parked` die laufende Zählung, die danach
/// wiederkommt. `hint`: Sie wurde inzwischen woanders geändert ("changed") oder
/// gelöscht ("gone").
let editing = null;
// Erst nach dem Laden speichern, sonst überschreibt der leere Startzustand den Entwurf.
let loaded = false;
let history = [];
let tombstones = {};
let openId = null;

const isEmpty = (b) => !b.name && !b.note && b.expected === null &&
  ![b.counts, b.rolls].some((x) => Object.values(x).some(Boolean));
const saveDraft = () => { if (loaded) save(DRAFT_KEY, { cur: cur.code, board, editing }); };
/// Das Wechselgeld, das für die Zählung auf dem Brett gilt.
const boardFloat = () => (editing ? editing.float : settings.float);

function totals(b = board) {
  let notes = 0, loose = 0, rolls = 0, noteCount = 0, coinCount = 0, rollCount = 0;
  denoms.notes.forEach((d) => { const n = b.counts[d.c] || 0; notes += n * d.c; noteCount += n; });
  denoms.coins.forEach((d) => {
    const n = b.counts[d.c] || 0, r = (d.roll && b.rolls[d.c]) || 0;
    loose += n * d.c; coinCount += n;
    rolls += r * d.roll * d.c || 0; rollCount += r;
  });
  return { notes, coins: loose + rolls, loose, rolls, noteCount, coinCount, rollCount, total: notes + loose + rolls };
}

/// Das Zählbrett in der Form einer gespeicherten Zählung: Münzen aus Rollen
/// stehen mit in `counts`, damit auch ältere Versionen richtig rechnen.
function boardEntry() {
  const sum = totals();
  const counts = {}, rolls = {};
  denoms.notes.concat(denoms.coins).forEach((d) => {
    const r = (d.roll && board.rolls[d.c]) || 0;
    const n = (board.counts[d.c] || 0) + r * (d.roll || 0);
    if (n) counts[d.c] = n;
    if (r) rolls[d.c] = r;
  });
  const h = { cur: cur.code, counts, total: sum.total, notes: sum.notes, coins: sum.coins };
  // Damit auch eine ältere Version den Betrag richtig zeigt, die die Währung nicht kennt.
  if (cur.decimals !== 2) h.dec = cur.decimals;
  if (sum.rollCount) h.rolls = rolls;
  if (boardFloat()) h.float = boardFloat();
  if (board.expected !== null) h.expected = board.expected;
  if (board.name.trim()) h.name = board.name.trim();
  if (board.note.trim()) h.note = board.note.trim();
  return h;
}
function boardFrom(h) {
  const b = { ...emptyBoard(), name: h.name || "", note: h.note || "", expected: Number.isFinite(h.expected) ? h.expected : null };
  pieces(h).forEach((p) => { (p.kind === "roll" ? b.rolls : b.counts)[p.d.c] = p.n; });
  return b;
}

// ---- Zeilen ----
let inputs = [];
let rows = [];
let denoms = { notes: [], coins: [] };
function buildRow(d, kind) {
  const isNote = kind === "note", isRoll = kind === "roll";
  const name = isRoll ? t("{coin} {roll}", { coin: denomName(d), roll: rollWord(cur) }) : denomName(d);
  const value = isRoll ? d.c * d.roll : d.c;
  const bag = () => (isRoll ? board.rolls : board.counts);
  const max = isRoll ? 9999 : 999999;

  const row = document.createElement("div");
  row.className = "row";
  const badge = document.createElement("div");
  if (isNote) {
    badge.className = (d.ink ? "note ink" : "note") + (denomLabel(cur, d, true).length > 4 ? " long" : "");
    // Stückelungen, die es nicht mehr gibt, haben keine Farben.
    if (d.color) badge.style.background = `linear-gradient(115deg, ${d.hi} 0%, ${d.color} 45%, ${d.lo} 100%)`;
    if (d.ink) badge.style.color = d.ink;
  }
  else { badge.className = "coin " + (d.cls || "silver"); }
  badge.textContent = denomLabel(cur, d, isNote);
  if (isRoll) {
    badge.className = "roll " + d.cls;
    const size = document.createElement("small");
    size.textContent = "× " + d.roll;
    badge.append(size);
  }
  badge.setAttribute("aria-hidden", "true");

  const step = document.createElement("div");
  step.className = "stepper";
  const minus = document.createElement("button");
  minus.type = "button"; minus.textContent = "−";
  minus.setAttribute("aria-label", t("{name} eins weniger", { name }));
  const inp = document.createElement("input");
  inp.id = (isRoll ? "roll-" : "cnt-") + d.c; inp.inputMode = "numeric"; inp.pattern = "[0-9]*"; inp.autocomplete = "off";
  inp.setAttribute("enterkeyhint", "next"); inp.placeholder = "0"; inp.maxLength = String(max).length;
  inp.setAttribute("aria-label", isRoll
    ? t("Anzahl {name}, je {n} Stück", { name, n: d.roll })
    : t("Anzahl {name}", { name }));
  const plus = document.createElement("button");
  plus.type = "button"; plus.textContent = "+";
  plus.setAttribute("aria-label", t("{name} eins mehr", { name }));
  step.append(minus, inp, plus);
  const amt = document.createElement("div");
  amt.className = "amount num";

  const set = (n) => {
    bag()[d.c] = Math.max(0, Math.min(max, n | 0));
    tap(); update();
    say(t("{name}: {n} Stück, Gesamtsumme {sum}", { name, n: bag()[d.c], sum: fmt(totals().total) }), 700);
  };
  minus.addEventListener("click", () => set((bag()[d.c] || 0) - 1));
  plus.addEventListener("click", () => set((bag()[d.c] || 0) + 1));
  inp.addEventListener("focus", () => inp.select());
  inp.addEventListener("input", () => {
    const v = inp.value.replace(/\D/g, "").slice(0, inp.maxLength);
    if (v !== inp.value) inp.value = v;
    bag()[d.c] = v === "" ? 0 : parseInt(v, 10);
    update(true);
  });
  // Aus „007“ wird beim Verlassen 7.
  inp.addEventListener("blur", () => update());
  inp.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const next = inputs[inputs.indexOf(inp) + 1];
    if (next) next.focus(); else inp.blur();
  });
  inputs.push(inp);
  row.append(badge, step, amt);
  rows.push({ row, inp, amt, d, value, bag });
  return row;
}
/// Baut die Zeilen neu: für eine andere Währung, eine andere Auswahl der
/// Stückelungen oder eine Zählung aus dem Verlauf.
function buildRows() {
  inputs = []; rows = [];
  // Mit den Stückelungen, die es in dieser Version nicht mehr gibt, aber gezählt sind.
  denoms = entryDenoms({ cur: cur.code, counts: board.counts });
  const hidden = new Set(settings.hidden[cur.code] || []);
  // Ausgeblendet wird nur, was leer ist. Sonst zählte etwas unsichtbar mit.
  const shown = (d) => !hidden.has(d.c) || board.counts[d.c];
  const rolls = denoms.coins.filter((d) => d.roll && ((settings.rolls && !hidden.has(d.c)) || board.rolls[d.c]));
  const fill = (id, list, kind) => $(id).replaceChildren(...list.map((d) => buildRow(d, kind)));
  fill("list-notes", denoms.notes.filter(shown), "note");
  fill("list-coins", denoms.coins.filter(shown), "coin");
  fill("list-rolls", rolls, "roll");
  document.querySelector(".sec-notes").hidden = !$("list-notes").children.length;
  $("list-coins").parentElement.hidden = !$("list-coins").children.length;
  $("sec-rolls").hidden = !rolls.length;
  const noCoins = !rolls.length && !$("list-coins").children.length;
  document.querySelector(".sec-coins").hidden = noCoins;
  document.querySelector(".sec-notes").classList.toggle("alone", noCoins);
  $("rolls-title").textContent = rollsTitle(cur);
  document.querySelectorAll(".cur-sym").forEach((el) => showSymbol(el, cur));
}
/// „€“ neben einem Betragsfeld, auf der Seite, auf der es auch im Betrag steht.
function showSymbol(el, c) {
  el.textContent = symbolFirst(c) || c.sym;
  el.style.order = symbolFirst(c) ? -1 : "";
}
const rollsTitle = (c) => t(c.bags ? "Münzbeutel" : "Münzrollen");

// ---- Tastatur ----
// Solange sie offen ist, ist die Seite kleiner (MainViewController.swift). iOS
// scrollt aber nicht mit, wenn man mit dem Pfeil über der Tastatur ins nächste
// Feld springt, und die Speichern-Leiste zählt es nicht als Hindernis.
// Schlimmer: Liegt das nächste Feld unter der Leiste, überspringt der Pfeil es,
// und die Zahl landet in der falschen Zeile. Deshalb bleiben auch die Nachbarn frei.
const bar = document.querySelector(".bar");
function visibleArea() {
  const box = bar.getBoundingClientRect();
  const hint = $("toast").hidden ? Infinity : $("toast").getBoundingClientRect().top;
  return {
    top: parseFloat(getComputedStyle(document.body, "::before").height) || 0,
    // Direkt nach dem Öffnen der Tastatur meldet iOS für die Leiste noch die alte
    // Stelle. Sie klebt aber immer am unteren Rand.
    bottom: Math.min(box.height ? box.top : Infinity, window.innerHeight - box.height, hint),
  };
}
function keepFieldVisible(behavior) {
  const inp = document.activeElement;
  if (inp === $("set-float")) { inp.scrollIntoView({ block: "center" }); return; }
  const fields = inputs.concat([...document.querySelectorAll(".sec-info .set-row:not([hidden])")].map((r) => r.querySelector("input, textarea")));
  const i = fields.indexOf(inp);
  if (i < 0) return;
  const box = (el) => el.closest(".row, .set-row").getBoundingClientRect();
  const row = box(inp);
  const { top, bottom } = visibleArea();
  // Die Zeile selbst mitprüfen: Auf dem iPad steht das nächste Feld oben in der anderen Spalte.
  if (row.top >= top && row.bottom <= bottom && box(fields[i - 1] || inp).top >= top && box(fields[i + 1] || inp).bottom <= bottom) return;
  // In die Mitte: so sieht man auch, was davor und danach kommt.
  window.scrollBy({ top: (row.top + row.bottom - top - bottom) / 2, behavior });
}
let moving;
document.addEventListener("focusin", () => {
  // Solange die Liste noch rollt, verdeckt die Leiste nichts: auch wer schnell auf
  // den Pfeil tippt, überspringt so kein Feld.
  bar.classList.add("see-through");
  clearTimeout(moving);
  moving = setTimeout(() => bar.classList.remove("see-through"), 600);
  requestAnimationFrame(() => keepFieldVisible(smooth()));
});
// Die Tastatur geht auf oder zu. Hier ohne Bewegung: iOS stellt dabei selbst noch
// die Scrollposition um und bricht ein sanftes Scrollen ab. Deshalb auch der
// zweite Blick kurz danach.
let settle;
window.addEventListener("resize", () => {
  keepFieldVisible("auto");
  clearTimeout(settle);
  settle = setTimeout(() => keepFieldVisible("auto"), 350);
});

function sumLine(el, text, cents) {
  el.textContent = text + " · ";
  const b = document.createElement("b");
  b.textContent = fmt(cents);
  el.append(b);
}

const pcs = (n) => (n === 1 ? t("1 Stk") : t("{n} Stk", { n }));

/// „3,20 € zu wenig“, „2,00 € zu viel“ oder „Stimmt genau“.
function diffText(diff, c = cur) {
  if (!diff) return t("Stimmt genau");
  return t(diff < 0 ? "{sum} zu wenig" : "{sum} zu viel", { sum: fmt(Math.abs(diff), c) });
}

function update(fromTyping) {
  const sum = totals();
  rows.forEach((r) => {
    const n = r.bag()[r.d.c] || 0;
    if (!fromTyping || document.activeElement !== r.inp) r.inp.value = n ? String(n) : "";
    r.amt.textContent = fmt(n * r.value);
    r.row.classList.toggle("zero", n === 0);
  });
  $("total").textContent = fmt(sum.total);
  $("bar-total").textContent = fmt(sum.total);
  $("split-notes").textContent = fmt(sum.notes);
  $("split-coins").textContent = fmt(sum.coins);
  sumLine($("sum-notes"), pcs(sum.noteCount), sum.notes);
  sumLine($("sum-coins"), pcs(sum.coinCount), sum.loose);
  sumLine($("sum-rolls"), sum.rollCount + " " + rollWord(cur, sum.rollCount), sum.rolls);
  const float = boardFloat();
  // Erst wenn gezählt wird: vorher stünde da „Einnahmen −150,00 €“.
  const showFloat = !!float && sum.total > 0;
  $("float-line").hidden = !showFloat;
  if (showFloat) {
    $("float-amt").textContent = fmt(float);
    $("takings").textContent = fmt(sum.total - float);
  }
  const showSoll = board.expected !== null && sum.total > 0;
  $("soll-line").hidden = !showSoll;
  if (showSoll) {
    $("soll-amt").textContent = fmt(board.expected);
    $("soll-diff").textContent = diffText(sum.total - float - board.expected);
  }
  $("expected-hint").textContent = showSoll
    ? diffText(sum.total - float - board.expected)
    : t(float ? "Bareinnahmen laut Tagesabschluss, ohne Wechselgeld" : "Was laut Tagesabschluss bar drin sein müsste");
  renderWithdraw();
  saveDraft();
  renderToday();
}

// ---- Entnahme ----
let withdrawOpen = false;
/// Tabelle „Heraus / Bleibt“ für das Zählbrett und für gespeicherte Zählungen.
function withdrawTable(h) {
  const c = entryCurrency(h), w = withdrawal(h);
  const box = document.createElement("div");
  box.className = "wd";
  const table = document.createElement("div");
  table.setAttribute("role", "table");
  table.setAttribute("aria-label", t("Entnahme"));
  box.append(table);
  const line = (cls, ...cells) => {
    const tr = document.createElement("div");
    tr.className = "wd-row" + cls;
    tr.setAttribute("role", "row");
    cells.forEach((x) => {
      const e = document.createElement("span");
      e.setAttribute("role", cls === " wd-head" ? "columnheader" : "cell");
      e.textContent = x;
      tr.append(e);
    });
    table.append(tr);
  };
  line(" wd-head", "", t("Heraus"), t("Bleibt"));
  w.rows.forEach((r) => {
    const name = denomName(r.d, c) + (r.kind === "roll" ? " " + rollWord(c) : "");
    line(r.take ? "" : " none", name, r.take ? String(r.take) : "–", r.stay ? String(r.stay) : "–");
  });
  line(" wd-sum", t("Summe"), fmt(w.out, c), fmt(w.stay, c));
  if (w.over) {
    const hint = document.createElement("div");
    hint.className = "foot-note";
    hint.textContent = t(w.sure
      ? "Genau {float} bleiben mit diesen Scheinen und Münzen nicht übrig. Du müsstest wechseln."
      : "Näher an {float} kommt dieser Vorschlag nicht.", { float: fmt(h.float, c) });
    box.append(hint);
  }
  return box;
}
function renderWithdraw() {
  const h = boardEntry();
  const possible = !!h.float && h.total > h.float;
  const open = possible && withdrawOpen;
  $("btn-withdraw").hidden = !possible;
  $("btn-withdraw").textContent = t(open ? "Entnahme ausblenden" : "Entnahme vorschlagen");
  $("btn-withdraw").setAttribute("aria-expanded", String(open));
  $("withdraw").hidden = !open;
  if (open) {
    const list = document.createElement("div");
    list.className = "list";
    list.append(withdrawTable(h));
    $("withdraw").replaceChildren(list);
  }
}
$("btn-withdraw").addEventListener("click", () => { withdrawOpen = !withdrawOpen; renderWithdraw(); });

// ---- Angaben: Soll, Name, Notiz ----
/// Feld für einen Betrag. Beim Bearbeiten ohne Tausenderpunkt: aus „1.500“ und
/// einer 0 mehr würde sonst „1.5000“, und das liest niemand sicher richtig.
/// `get` gibt den Betrag oder null (leer), `set` bekommt beides.
function moneyField(inp, currency, get, set) {
  const show = () => { const v = get(); inp.value = v === null ? "" : v ? moneyText(currency(), v) : plainMoney(currency(), 0); };
  inp.addEventListener("input", () => set(/\d/.test(inp.value) ? parseMoney(currency(), inp.value) : null));
  inp.addEventListener("focus", () => { const v = get(); inp.value = v === null ? "" : plainMoney(currency(), v); inp.select(); });
  inp.addEventListener("blur", show);
  inp.addEventListener("change", show);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } });
  return show;
}
const showExpected = moneyField($("set-expected"), () => cur, () => board.expected, (v) => { board.expected = v; update(true); });
const showEditFloat = moneyField($("edit-float"), () => cur, () => (editing && editing.float) || null, (v) => {
  if (editing) editing.float = v || 0;
  update(true);
});
["name", "note"].forEach((key) => {
  $("set-" + key).addEventListener("input", () => { board[key] = $("set-" + key).value; saveDraft(); });
});
$("set-name").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("set-name").blur(); } });

/// Zeigt, was auf dem Brett liegt: nach dem Laden, Leeren, Speichern, Bearbeiten.
function showBoard() {
  buildRows();
  showExpected();
  showEditFloat();
  $("set-name").value = board.name;
  $("set-note").value = board.note;
  ["set-expected", "edit-float"].forEach((id) => { $(id).placeholder = plainMoney(cur, 0); });
  $("row-edit-float").hidden = !editing;
  renderEditNote();
  $("btn-reset-top").hidden = !!editing;
  $("bar-label").textContent = t(editing ? "in Bearbeitung" : "Gesamt");
  update();
}

function renderEditNote() {
  $("edit-note").hidden = !editing;
  if (!editing) return;
  const gone = editing.hint === "gone";
  $("edit-text").textContent = t("Du bearbeitest die Zählung vom {when}.", { when: whenText(editing) }) +
    (editing.hint ? " " + t(gone
      ? "Sie wurde inzwischen gelöscht. Wenn du speicherst, ist sie wieder da."
      : "Sie wurde inzwischen auf einem anderen Gerät geändert. Wenn du speicherst, gilt deine Fassung.") : "");
}

/// Schon benutzte Namen erscheinen als Vorschlag über der Tastatur.
function renderNames() {
  const names = [...new Set(history.map((h) => h.name).filter(Boolean))].slice(0, 8);
  $("names").replaceChildren(...names.map((n) => { const o = document.createElement("option"); o.value = n; return o; }));
}

// ---- Neu zählen ----
/// Rückfrage im iOS-Stil: natives Aktionsblatt, das am angetippten Knopf hängt
/// (MainViewController.swift). Im Browser reicht das einfache confirm().
async function confirmSheet(anchor, title, message, confirmLabel) {
  if (!isNative) return window.confirm(title + "\n\n" + message);
  const r = anchor.getBoundingClientRect();
  try {
    const { confirmed } = await Confirm.ask({
      title, message, confirm: confirmLabel, cancel: t("Abbrechen"), x: r.left, y: r.top, w: r.width, h: r.height,
    });
    return !!confirmed;
  } catch (e) {
    return false;
  }
}

// Rückfrage über das Aktionsblatt; danach noch ein paar Sekunden „Rückgängig“.
let resetUndo = false;
$("btn-reset-top").addEventListener("click", async () => {
  if (isEmpty(board)) { nothingCounted(); return; }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const ok = await confirmSheet(
    $("btn-reset-top"),
    t("Neu zählen?"),
    t("Stückzahlen, Soll, Name und Notiz werden geleert. Gespeicherte Zählungen bleiben erhalten."),
    t("Zählung leeren")
  );
  if (!ok) return;
  const before = board;
  board = emptyBoard();
  showBoard();
  tap(ImpactStyle.Medium);
  toast(t("Alles auf 0 gesetzt"), t("Rückgängig"), () => {
    resetUndo = false;
    board = before;
    showBoard();
    toast(t("Zählung wiederhergestellt"));
  }, () => { resetUndo = false; });
  resetUndo = true;
});

let toastTimer;
let toastEnd = null;
/// Kurzer Hinweis unten. Mit `actionLabel` bekommt er einen Knopf (z. B.
/// „Rückgängig“) und bleibt etwas länger stehen, damit man ihn erwischt.
/// `onEnd` läuft, wenn der Hinweis verschwindet, ohne dass der Knopf getippt
/// wurde: nach Ablauf der Zeit oder weil ein neuer Hinweis kommt.
///
/// Ein einfacher Hinweis verdrängt keinen mit Knopf. Sonst nähme z. B. „Es ist
/// nichts gespeichert“ das „Rückgängig“ weg und machte die Löschung endgültig.
function toast(msg, actionLabel, onAction, onEnd) {
  if (!actionLabel && !$("toast").hidden && $("toast").classList.contains("has-action")) { say(msg); return; }
  closeToast();
  const el = $("toast");
  el.textContent = "";
  const text = document.createElement("span");
  text.textContent = msg;
  el.append(text);
  if (actionLabel) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = actionLabel;
    b.addEventListener("click", () => {
      toastEnd = null;
      closeToast();
      onAction();
    });
    el.append(b);
  }
  el.classList.toggle("has-action", !!actionLabel);
  el.hidden = false;
  toastEnd = onEnd || null;
  toastTimer = setTimeout(closeToast, actionLabel ? 7000 : 2200);
  say(actionLabel ? msg + ". " + t("{action} ist möglich.", { action: actionLabel }) : msg);
}
function closeToast() {
  $("toast").hidden = true;
  clearTimeout(toastTimer);
  const end = toastEnd;
  toastEnd = null;
  if (end) end();
}
/// Beim zweiten Tipp auf „Speichern“ steht oben schon 0. Der Hinweis „gespeichert“
/// (oder „Rückgängig“) soll dann stehen bleiben.
function nothingCounted() {
  if ($("toast").hidden) toast(t("Es ist noch nichts gezählt"));
}

let sayTimer;
/// Sagt VoiceOver etwas an (unsichtbares Feld #live).
function say(text, delay = 100) {
  clearTimeout(sayTimer);
  $("live").textContent = "";
  sayTimer = setTimeout(() => { $("live").textContent = text; }, delay);
}

const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

// ---- Gespeicherte Zählungen ----
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function breakdown(h) {
  const c = entryCurrency(h);
  const list = entryDenoms(h);
  const counts = h.counts || {}, rolls = h.rolls || {};
  const wrap = el("div", "bd");
  // Scheine und Münzen als eigene Blöcke wie oben beim Zählen: Stückelung,
  // Stückzahl, Betrag. Auf dem iPad stehen die Blöcke nebeneinander.
  [[t("Scheine"), list.notes, h.notes], [t("Münzen"), list.coins, h.coins]].forEach(([name, all, subtotal]) => {
    const used = all.filter((d) => counts[d.c]);
    if (!used.length) return;
    const g = el("div", "bd-group");
    const head = el("div", "bd-head");
    head.append(el("span", "", name), el("span", "num", fmt(subtotal, c)));
    g.append(head);
    used.forEach((d) => {
      const n = counts[d.c], r = d.roll && rolls[d.c];
      const label = el("span", "bd-d", denomName(d, c));
      if (r) label.append(el("small", "", t("davon {n} {roll} je {size}", { n: r, roll: rollWord(c, r), size: d.roll })));
      g.append(label, el("span", "bd-n num", pcs(n)), el("span", "bd-a num", fmt(n * d.c, c)));
    });
    wrap.append(g);
  });
  const diff = difference(h);
  if (h.float || diff !== null) {
    const f = el("div", "bd-foot");
    const line = (name, value) => f.append(el("span", "", name), el("span", "num", value));
    if (h.float) {
      line(t("Abzgl. Wechselgeld"), "− " + fmt(h.float, c));
      line(t("Einnahmen"), fmt(takings(h), c));
    }
    if (diff !== null) {
      line(t("Soll laut Kasse"), fmt(h.expected, c));
      line(t("Differenz"), diffText(diff, c));
      f.lastChild.classList.add(diff ? "off" : "fits");
    }
    if (h.float && h.total > h.float) {
      const btn = smallBtn(t("Entnahme vorschlagen"), "wd-btn", () => {
        const open = f.querySelector(".wd");
        if (open) open.remove(); else f.append(withdrawTable(h));
        btn.textContent = t(open ? "Entnahme vorschlagen" : "Entnahme ausblenden");
        btn.setAttribute("aria-expanded", String(!open));
      });
      btn.setAttribute("aria-expanded", "false");
      f.append(btn);
    }
    wrap.append(f);
  }
  return wrap;
}

function smallBtn(text, cls, onClick) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "btn small " + cls; b.textContent = text;
  b.addEventListener("click", onClick);
  return b;
}

const DATES = {
  day: { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" },
  // 05/06/2026 heißt in den USA etwas anderes als in London, „5 Jun 2026“ nicht.
  dayEn: { weekday: "short", day: "numeric", month: "short", year: "numeric" },
  time: { hour: "2-digit", minute: "2-digit" },
  long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  month: { month: "long", year: "numeric" },
};
const dateFormats = {};
const formatDate = (kind, at) => (dateFormats[lang + kind] ||= new Intl.DateTimeFormat(locale(), DATES[kind])).format(at);
/// „Mi., 23.12.2026, 14:05 Uhr“, ohne `weekday` nur das Datum.
const whenText = (h, weekday) => t("{date}, {time} Uhr", {
  date: weekday ? formatDate(lang === "de" ? "day" : "dayEn", h.at) : dateText(new Date(h.at)), time: formatDate("time", h.at),
});

function renderToday() { $("today").textContent = formatDate("long", new Date()); }

const countText = (n) => (n === 1 ? t("1 Zählung") : t("{n} Zählungen", { n }));

// Nur der neueste Monat ist von selbst offen. Was man auf- oder zuklappt, bleibt so.
const monthOpen = new Map();
function renderHistory() {
  const box = $("history");
  box.textContent = "";
  $("hist-count").textContent = history.length ? String(history.length) : "";
  renderNames();
  if (!history.length) {
    box.append(el("div", "empty", t("Noch nichts gespeichert. Wenn du fertig gezählt hast, tippe unten auf „Speichern“.")));
    return;
  }
  byMonth(history).forEach((g, i) => {
    const month = el("div", "month");
    const head = el("button", "month-head");
    head.type = "button";
    const open = () => monthOpen.get(g.key) ?? i === 0;
    head.setAttribute("aria-expanded", String(open()));
    const sums = el("span", "mt num");
    g.sums.forEach(({ cur: c, sum }) => sums.append(el("span", "", fmt(sum, c))));
    head.append(
      el("span", "", formatDate("month", g.at)), sums,
      el("small", "", countText(g.items.length) + (g.float ? ", " + t("Wechselgeld abgezogen") : ""))
    );
    // Eine kleine Fläche je Monat statt eines langen Verlaufs: zugeklappte
    // Monate werden gar nicht erst gebaut.
    const fill = () => { if (open()) month.append(...g.items.map(historyItem)); };
    head.addEventListener("click", () => {
      monthOpen.set(g.key, !open());
      head.setAttribute("aria-expanded", String(open()));
      while (head.nextSibling) head.nextSibling.remove();
      if (!open() && g.items.some((h) => h.id === openId)) openId = null;
      fill();
    });
    month.append(head);
    fill();
    box.append(month);
  });
}

function historyItem(h) {
  const item = el("div", "hist-item");
  const head = el("button", "hist-head");
  head.type = "button";
  head.setAttribute("aria-expanded", String(openId === h.id));
  const hc = entryCurrency(h);
  const right = el("span", "ht num", fmt(h.total, hc));
  const diff = difference(h);
  if (editing && editing.id === h.id) right.append(el("span", "chip", t("in Bearbeitung")));
  else if (diff !== null) right.append(el("span", "chip " + (diff ? "off" : "fits"), diff ? (diff > 0 ? "+" : "−") + fmt(Math.abs(diff), hc) : t("stimmt")));
  if (h.name) head.append(el("span", "hist-name", h.name), right, el("small", "", whenText(h, true)));
  else head.append(el("span", "", whenText(h, true)), right);
  head.append(el("small", "", t("Scheine {notes} · Münzen {coins}", { notes: fmt(h.notes, hc), coins: fmt(h.coins, hc) })));
  head.addEventListener("click", () => toggleEntry(h, item, head));
  item.append(head);
  if (openId === h.id) item.append(entryBody(h));
  return item;
}

function entryBody(h) {
  const body = el("div", "hist-body");
  const act = el("div", "actions");
  if (entryCurrency(h).unknown) {
    body.append(el("div", "foot-note", t("Diese Währung kennt deine Version von Zählbrett noch nicht. Bitte aktualisiere die App.")));
  } else {
    body.append(breakdown(h));
    if (h.note) body.append(el("div", "hist-note", h.note));
    if (h.edited) body.append(el("div", "foot-note", t("Zuletzt geändert am {when}", { when: whenText({ at: h.edited }) })));
    act.append(
      smallBtn(t("Teilen"), "", () => shareEntryText(h)),
      smallBtn("PDF", "", (e) => shareEntryPdf(h, e.currentTarget)),
      smallBtn(t("Bearbeiten"), "", () => startEdit(h))
    );
  }
  act.append(smallBtn(t("Löschen"), "danger push-right", (e) => askDeleteOne(h, e.currentTarget)));
  body.append(act);
  return body;
}

/// Klappt eine Zählung auf und die vorher offene zu. Nur diese zwei werden
/// angefasst: so behält VoiceOver seine Stelle, und die angetippte Zeile bleibt
/// unter dem Finger, statt mit der zuklappenden nach oben wegzurutschen.
function toggleEntry(h, item, head) {
  const before = head.getBoundingClientRect().top;
  const open = $("history").querySelector(".hist-body");
  if (open) {
    open.previousElementSibling.setAttribute("aria-expanded", "false");
    open.remove();
  }
  openId = openId === h.id ? null : h.id;
  if (openId) {
    item.append(entryBody(h));
    head.setAttribute("aria-expanded", "true");
  }
  window.scrollBy(0, head.getBoundingClientRect().top - before);
  if (!openId) return;
  // Ragt sie unten hinter die Leiste, so weit hochschieben, wie die Kopfzeile Platz hat.
  const { top, bottom } = visibleArea();
  const hiddenPart = item.getBoundingClientRect().bottom + 8 - bottom;
  const room = head.getBoundingClientRect().top - top;
  if (hiddenPart > 0 && room > 0) window.scrollBy({ top: Math.min(hiddenPart, room), behavior: smooth() });
}

// ---- Gespeicherte Zählung bearbeiten ----
// Eine Änderung ersetzt die Zählung durch eine neue mit demselben Datum, die alte
// gilt als gelöscht. So kommt sie auch auf Geräten mit älterer Version richtig an:
// Die gleichen nur ab, welche Zählungen es gibt, nicht, ob sich eine geändert hat.
const editOf = (h) => ({ id: h.id, at: h.at, float: h.float || 0, old: h.old || [], from: h, hint: "" });
function startEdit(h) {
  if (editing) { toast(t("Beende erst die laufende Bearbeitung")); return; }
  // „Rückgängig“ von „Neu zählen“ gehört zum Brett von vorher.
  if (resetUndo) closeToast();
  editing = { ...editOf(h), parked: board };
  board = boardFrom(h);
  cur = entryCurrency(h);
  openId = null;
  showBoard();
  renderHistory();
  // Der angetippte Knopf ist weg. Ohne neues Ziel finge VoiceOver ganz oben an.
  $("edit-text").focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: smooth() });
  say($("edit-text").textContent);
}
/// Zurück zur laufenden Zählung.
function endEdit() {
  board = editing.parked;
  editing = null;
  cur = home();
  showBoard();
  renderHistory();
}
/// Der Verlauf hat sich geändert: Gibt es die Zählung noch, die gerade bearbeitet
/// wird? Hat ein anderes Gerät sie geändert, geht es mit der neuen Fassung weiter.
/// Was man selbst schon eingetippt hat, bleibt in jedem Fall stehen.
function followEdit() {
  if (!editing) return;
  const untouched = !isChanged(editing.from);
  if (history.some((h) => h.id === editing.id)) {
    if (editing.hint !== "gone") return;
    editing.hint = "";
  } else {
    const next = history.find((h) => (h.old || []).includes(editing.id));
    if (untouched && !next) { endEdit(); return; }
    if (next) {
      editing = { ...editOf(next), parked: editing.parked, float: untouched ? next.float || 0 : editing.float, hint: untouched ? "" : "changed" };
      if (untouched) { board = boardFrom(next); showBoard(); }
    } else editing.hint = "gone";
  }
  renderEditNote();
  saveDraft();
}
/// Ob auf dem Brett etwas anderes liegt als in der gespeicherten Zählung.
function isChanged(h = history.find((x) => x.id === editing.id) || editing.from) {
  if (!h) return true;
  const { id, at, edited, old, ...before } = h;
  const now = boardEntry();
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const nonZero = (x) => Object.fromEntries(Object.entries(x || {}).filter(([, n]) => n));
  return !(same(nonZero(before.counts), now.counts) && same(nonZero(before.rolls), nonZero(now.rolls)) &&
    ["float", "expected", "name", "note"].every((k) => same(before[k], now[k])));
}
$("btn-edit-cancel").addEventListener("click", async () => {
  if (isChanged() && !(await confirmSheet(
    $("btn-edit-cancel"),
    t("Änderungen verwerfen?"),
    t(history.some((h) => h.id === editing.id)
      ? "Die gespeicherte Zählung bleibt, wie sie war."
      : "Die gespeicherte Zählung wurde inzwischen gelöscht. Verwirfst du auch das hier, ist sie ganz weg."),
    t("Verwerfen")
  ))) return;
  if (!editing) return;
  endEdit();
  $("btn-reset-top").focus({ preventScroll: true });
});

$("btn-save").addEventListener("click", () => {
  // Vor dem Laden wäre der Verlauf leer und ginge beim Speichern verloren.
  if (!loaded) return;
  const sum = totals();
  if (sum.total === 0) { nothingCounted(); return; }
  closeToast();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const edit = editing;
  if (edit && !isChanged()) { endEdit(); toast(t("Nichts geändert")); return; }
  const now = Date.now();
  let id = now;
  while (history.some((h) => h.id === String(id))) id++;
  const entry = { id: String(id), at: edit ? edit.at : now, ...boardEntry() };
  if (edit) {
    entry.edited = now;
    entry.old = edit.old.concat(edit.id).slice(-20);
    tombstones[edit.id] = Math.max(now, edit.at);
    save(TOMB_KEY, tombstones);
    history = history.filter((h) => h.id !== edit.id);
  }
  history = history.concat(entry).sort((a, b) => b.at - a.at);
  save(HIST_KEY, history);
  monthOpen.set(monthKey(entry.at), true);
  tap(ImpactStyle.Medium);
  if (edit) endEdit();
  else {
    // Danach beginnt die nächste Zählung bei 0 – die gespeicherte steht unten im Verlauf.
    board = emptyBoard();
    withdrawOpen = false;
    showBoard();
    renderHistory();
  }
  window.scrollTo({ top: 0, behavior: smooth() });
  toast(edit ? t("Änderung gespeichert") : t("{sum} gespeichert", { sum: fmt(entry.total, entryCurrency(entry)) }));
  syncNow();
  if (!edit) askForReview();
});

// Nach der 3., 10. und 30. gespeicherten Zählung um eine Bewertung bitten,
// kurz nachdem die Bestätigung zu sehen war. Ob das Fenster kommt, entscheidet iOS.
async function askForReview() {
  if (!isNative) return;
  const n = (await load(SAVES_KEY, 0)) + 1;
  save(SAVES_KEY, n);
  if ([3, 10, 30].includes(n)) setTimeout(() => Review.request().catch(() => {}), 1500);
}

// ---- Löschen ----
// Erst eine Rückfrage am Knopf, dann noch ein paar Sekunden „Rückgängig“.
// Endgültig gelöscht (und an iCloud gemeldet) wird erst, wenn der Hinweis
// verschwindet oder die App in den Hintergrund geht. Eine an iCloud gemeldete
// Löschung lässt sich nicht mehr zurückholen, deshalb diese Gnadenfrist.
let pendingDel = null;
const cloudNote = () => (cloudEnabled()
  ? " " + t("Das gilt auch für deine anderen Geräte mit iCloud.")
  : cloudAvailable() ? " " + t("Der iCloud-Abgleich ist aus, deshalb gilt das nur für dieses Gerät.") : "");

function deleteEntries(ids, msg) {
  const now = history.filter((h) => ids.has(h.id));
  if (!now.length) return;
  // Ist die vorige Löschung noch offen, gehört sie mit dazu: ein „Rückgängig“ für
  // alle. pendingDel vorher leeren, damit das Ende des alten Hinweises nichts
  // endgültig macht.
  const removed = (pendingDel ? pendingDel.removed : []).concat(now);
  // Ob das Löschen auch für die anderen Geräte gilt, hat die Rückfrage gerade gesagt.
  // Wer in den Sekunden danach den iCloud-Schalter umlegt, ändert daran nichts mehr.
  // Ohne Abgleich gibt es keinen Grabstein: Er würde die Zählungen beim
  // Wiedereinschalten sonst auch auf den anderen Geräten löschen.
  const everywhere = (pendingDel ? pendingDel.everywhere : []).concat(settings.cloud ? now : []);
  pendingDel = null;
  closeToast();
  if (removed.length > now.length) msg = t("{n} Zählungen gelöscht", { n: removed.length });
  history = history.filter((h) => !ids.has(h.id));
  pendingDel = { removed, everywhere };
  openId = null;
  followEdit();
  renderHistory();
  renderSettings();
  tap(ImpactStyle.Medium);
  toast(msg, t("Rückgängig"), () => {
    pendingDel = null;
    history = history.concat(removed).sort((a, b) => b.at - a.at);
    followEdit();
    renderHistory();
    renderSettings();
    toast(t(removed.length === 1 ? "Zählung wiederhergestellt" : "Zählungen wiederhergestellt"));
    syncNow();
  }, commitDelete);
}

function commitDelete() {
  if (!pendingDel) return;
  const { removed, everywhere } = pendingDel;
  everywhere.forEach((h) => { tombstones[h.id] = Math.max(Date.now(), h.at); });
  // „Nur auf diesem Gerät“ gilt auch für bearbeitete Zählungen: Deren alte Fassung
  // darf aus iCloud wiederkommen, sonst wäre sie auch auf den anderen Geräten weg.
  removed.filter((h) => !everywhere.includes(h)).forEach((h) => (h.old || []).forEach((id) => { delete tombstones[id]; }));
  pendingDel = null;
  save(HIST_KEY, history);
  save(TOMB_KEY, tombstones);
  syncNow();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") {
    // Endgültig, also darf auch kein „Rückgängig“ mehr dastehen.
    if (pendingDel) closeToast();
    return;
  }
  renderToday();
  // Vielleicht wurde iCloud inzwischen in den Einstellungen des Geräts angeschaltet.
  if (loaded) refreshCloud();
});

async function askDeleteOne(h, btn) {
  const ok = await confirmSheet(
    btn,
    t("Zählung löschen?"),
    t("Die Zählung vom {when} über {sum} wird gelöscht.", { when: whenText(h), sum: fmt(h.total, entryCurrency(h)) }) + cloudNote(),
    t("Zählung löschen")
  );
  if (ok) deleteEntries(new Set([h.id]), t("Zählung gelöscht"));
}

// ---- Export ----
async function shareEntryText(h) {
  try {
    const res = await shareText(t("Kassenzählung"), buildText(h));
    if (res === "copied") toast(t("Aufstellung kopiert"));
  } catch (e) {
    toast(t("Teilen hat nicht geklappt"));
  }
}

async function shareEntryPdf(h, btn) {
  if (btn) btn.disabled = true;
  try {
    const { base64, fileName } = await buildPdf(h, __APP_VERSION__);
    await shareFile({ fileName, base64, mime: "application/pdf", title: t("Kassenbericht") });
  } catch (e) {
    toast(t("PDF hat nicht geklappt"));
  } finally {
    if (btn) btn.disabled = false;
  }
}

$("btn-export").addEventListener("click", async () => {
  if (!history.length) { toast(t("Es ist nichts gespeichert")); return; }
  try {
    const region = isNative ? await Region.get().catch(() => ({})) : {};
    await shareFile({
      fileName: csvFileName(), text: buildCsv(history, region),
      mime: "text/csv", title: t("Zählbrett – alle Zählungen"),
    });
  } catch (e) {
    toast(t("Export hat nicht geklappt"));
  }
});

// ---- iCloud-Abgleich ----
// Lokal ist die Wahrheit: gespeichert wird immer sofort auf dem Gerät, der
// Abgleich kommt obendrauf. Fällt iCloud aus oder ist keins angemeldet, merkt
// man beim Zählen nichts davon.
const localState = () => ({ items: history, tombstones });

let syncJob = Promise.resolve();
let cloudFull = false;
/// Einer nach dem anderen: zwei gleichzeitige Abgleiche überschrieben sich sonst.
function syncNow(announce) {
  syncJob = syncJob.then(() => syncOnce(announce)).catch(() => {});
  return syncJob;
}

async function syncOnce(announce) {
  if (!cloudEnabled()) return;
  const cloud = await cloudRead();
  // Während „Rückgängig“ noch geht, nicht abgleichen: iCloud würde die
  // ausgeblendeten Zählungen sonst sofort wieder hereinholen. Danach kommt er
  // von allein. Erst hier prüfen, denn beim Lesen kann etwas passiert sein.
  if (!cloud || pendingDel) return;
  const mine = localState();
  const merged = mergeStates(mine, cloud);
  if (!sameState(merged, mine)) {
    const before = new Set(history.map((h) => h.id));
    const fresh = merged.items.filter((h) => !before.has(h.id));
    const added = fresh.length;
    const gone = before.size + added - merged.items.length;
    // Eine Änderung kommt als neue Zählung an, die eine alte ersetzt.
    const changed = fresh.filter((h) => (h.old || []).some((id) => before.has(id))).length;
    history = merged.items;
    tombstones = merged.tombstones;
    save(HIST_KEY, history);
    save(TOMB_KEY, tombstones);
    followEdit();
    renderHistory();
    if (!$("settings").hidden) renderSettings();
    if (announce && added && changed === added) {
      toast(added === 1 ? t("Eine Zählung auf einem anderen Gerät geändert") : t("{n} Zählungen auf einem anderen Gerät geändert", { n: added }));
    } else if (announce && added) {
      toast(added === 1 ? t("Eine Zählung aus iCloud übernommen") : t("{n} Zählungen aus iCloud übernommen", { n: added }));
    } else if (announce && gone) {
      toast(gone === 1 ? t("Eine Zählung auf einem anderen Gerät gelöscht") : t("{n} Zählungen auf einem anderen Gerät gelöscht", { n: gone }));
    }
  }
  const out = fitCloud(merged);
  setCloudFull(out.items.length < merged.items.length);
  // Ein frisch installiertes Gerät schreibt so auch keinen leeren Verlauf, bevor
  // iCloud seinen Stand geliefert hat.
  if (needsWrite(out, cloud)) await cloudWrite(out);
}

function setCloudFull(full) {
  if (full === cloudFull) return;
  cloudFull = full;
  $("storage-note").textContent = storageNote();
}

/// Nach dem Start und bei jeder Rückkehr in die App.
async function refreshCloud() {
  await initCloud();
  $("storage-note").textContent = storageNote();
  renderCloud();
  await syncNow(true);
}

function storageNote() {
  if (cloudEnabled() && cloudFull) return t("Auf diesem Gerät gespeichert. In iCloud ist kein Platz mehr für alle, dort liegen nur die neuesten.");
  if (cloudEnabled() && cloudSignedIn()) return t("Auf diesem Gerät gespeichert und über iCloud abgeglichen.");
  if (cloudEnabled()) return t("Auf diesem Gerät gespeichert. Bist du bei iCloud angemeldet, auch auf deinen anderen Geräten.");
  if (isNative && cloudAvailable()) return t("Gespeichert nur auf diesem Gerät. Der iCloud-Abgleich ist ausgeschaltet.");
  if (isNative) return t("Gespeichert nur auf diesem Gerät.");
  return t("Gespeichert nur in diesem Browser.");
}

// ---- Einstellungen ----
function saveSettings() { if (loaded) save(SETTINGS_KEY, settings); }

function applyTheme() {
  const t = settings.theme;
  if (t === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* egal */ }
  if (isNative) Appearance.set({ style: t }).catch(() => {});
}

/// Sprache der App laut iOS, im Browser die des Browsers.
let deviceLang = navigator.language;
/// Stellt alles auf die gewählte Sprache um.
function applyLang(next = pickLang(settings.lang, deviceLang)) {
  setLang(next);
  try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* egal */ }
  translatePage();
  $("set-currency").replaceChildren(...CURRENCY_CODES.map((code) => {
    const o = document.createElement("option");
    o.value = code;
    o.textContent = t(CURRENCIES[code].name) + " (" + CURRENCIES[code].sym + ")";
    return o;
  }));
  // Hilfe und Datenschutz haben unten einen englischen Abschnitt.
  document.querySelectorAll("a.set-row").forEach((a) => { a.hash = lang === "en" ? "en" : ""; });
  $("storage-note").textContent = storageNote();
  showBoard();
  renderHistory();
  renderSettings();
}

function renderSettings() {
  const c = home();
  $("set-currency").value = c.code;
  // Beim Bearbeiten liegt eine gespeicherte Zählung auf dem Brett, die behält ihre Währung.
  $("set-currency").disabled = !!editing;
  $("currency-hint").hidden = !editing;
  showSymbol($("float-sym"), c);
  $("set-float").placeholder = plainMoney(c, 0);
  $("set-float").value = moneyText(c, settings.float);
  renderChips();
  $("rolls-box").hidden = !c.coins.some((d) => d.roll);
  $("rolls-label").textContent = rollsTitle(c);
  $("rolls-hint").textContent = t(c.bags ? "Volle Beutel von der Bank extra zählen" : "Volle Rollen von der Bank extra zählen");
  $("set-rolls").checked = settings.rolls;
  renderCloud();
  const hap = $("set-haptics");
  hap.disabled = !isNative;
  hap.checked = isNative && settings.haptics;
  ["theme", "lang"].forEach((key) => $("set-" + key).querySelectorAll("button").forEach((b) => {
    b.setAttribute("aria-pressed", String(b.dataset.v === settings[key]));
  }));
}

/// Ein Knopf je Stückelung: an = steht in der Liste.
function renderChips() {
  const c = home(), hidden = settings.hidden[c.code] || [];
  const all = c.notes.concat(c.coins);
  $("denom-chips").replaceChildren(...all.map((d) => {
    const b = el("button", "chip-btn", denomName(d, c));
    b.type = "button";
    b.setAttribute("aria-pressed", String(!hidden.includes(d.c)));
    b.addEventListener("click", () => {
      const now = settings.hidden[c.code] || [];
      const next = now.includes(d.c) ? now.filter((x) => x !== d.c) : now.concat(d.c);
      if (all.every((x) => next.includes(x.c))) { toast(t("Mindestens eine Stückelung muss bleiben")); return; }
      settings.hidden = { ...settings.hidden, [c.code]: next };
      saveSettings();
      b.setAttribute("aria-pressed", String(!next.includes(d.c)));
      showBoard();
      tap();
    });
    return b;
  }));
}

function renderCloud() {
  const cloud = $("set-cloud");
  cloud.disabled = !cloudAvailable();
  cloud.checked = cloudAvailable() && settings.cloud;
  $("cloud-hint").textContent = !isNative
    ? t("Nur in der App auf iPhone und iPad")
    : cloudAvailable()
      ? t(cloudSignedIn() ? "Gespeicherte Zählungen auf allen deinen Geräten" : "Gespeicherte Zählungen auf allen deinen Geräten, wenn du bei iCloud angemeldet bist")
      : t("Auf diesem Gerät nicht verfügbar");
}

// Was unter den Einstellungen liegt, darf weder die Tab-Taste noch VoiceOver erreichen.
// (inert kennt iOS erst ab 15.5, aria-hidden schon immer.)
const behindSheet = document.querySelectorAll(".wrap, .bar");
function openSettings() {
  renderSettings();
  $("settings").hidden = false;
  $("settings").scrollTop = 0;
  document.body.classList.add("sheet-open");
  behindSheet.forEach((el) => { el.inert = true; el.setAttribute("aria-hidden", "true"); });
  // Fokus aufs Blatt selbst (für VoiceOver), ohne sichtbaren Ring am Fertig-Knopf.
  $("settings").focus({ preventScroll: true });
}
function closeSettings() {
  if (document.activeElement === $("set-float")) $("set-float").blur();
  $("settings").hidden = true;
  document.body.classList.remove("sheet-open");
  behindSheet.forEach((el) => { el.inert = false; el.removeAttribute("aria-hidden"); });
  $("btn-settings").focus({ preventScroll: true });
}
$("btn-settings").addEventListener("click", openSettings);
$("settings-done").addEventListener("click", closeSettings);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("settings").hidden) closeSettings();
});

moneyField($("set-float"), home, () => settings.float || null, (v) => {
  settings.float = v || 0;
  saveSettings();
  update();
});

// Währung wechseln: die Stückelungen passen nicht mehr zur laufenden Zählung,
// deshalb vorher fragen und die Zählung leeren. Gespeicherte Zählungen behalten
// ihre Währung.
$("set-currency").addEventListener("change", async () => {
  const sel = $("set-currency");
  const next = getCurrency(sel.value);
  if (next === cur || editing) return;
  if (totals().total > 0) {
    const ok = await confirmSheet(
      sel,
      t("Währung auf {name} umstellen?", { name: t(next.name) }),
      t("Die laufende Zählung über {sum} wird dabei geleert. Gespeicherte Zählungen bleiben erhalten.", { sum: fmt(totals().total) }),
      t("Umstellen")
    );
    if (!ok) { sel.value = cur.code; return; }
  }
  // „Rückgängig“ von „Neu zählen“ gehört zur alten Währung.
  if (resetUndo) closeToast();
  // Jede Währung hat ihr eigenes Wechselgeld: aus 150 € werden nicht 150 Kč.
  settings.floats = { ...settings.floats, [cur.code]: settings.float };
  settings.float = settings.floats[next.code] || 0;
  cur = next;
  settings.currency = cur.code;
  saveSettings();
  // Name und Notiz bleiben, der Betrag laut Kasse passt nicht mehr.
  board = { ...board, counts: {}, rolls: {}, expected: null };
  showBoard();
  renderSettings();
  tap();
});

$("set-rolls").addEventListener("change", () => {
  settings.rolls = $("set-rolls").checked;
  saveSettings();
  showBoard();
  tap();
});
$("set-cloud").addEventListener("change", () => {
  settings.cloud = $("set-cloud").checked;
  saveSettings();
  setCloudWanted(settings.cloud);
  $("storage-note").textContent = storageNote();
  if (settings.cloud) syncNow(true);
});
$("set-haptics").addEventListener("change", () => {
  settings.haptics = $("set-haptics").checked;
  saveSettings();
  tap();
});
[["theme", applyTheme], ["lang", () => applyLang()]].forEach(([key, apply]) => {
  $("set-" + key).addEventListener("click", (e) => {
    const b = e.target.closest("button[data-v]");
    if (!b) return;
    settings[key] = b.dataset.v;
    saveSettings();
    apply();
    renderSettings();
  });
});

$("btn-wipe").addEventListener("click", async () => {
  if (!history.length) { toast(t("Es ist nichts gespeichert")); return; }
  const n = history.length;
  // Kommt während der Rückfrage eine Zählung vom anderen Gerät dazu, bleibt sie.
  const ids = new Set(history.map((h) => h.id));
  const ok = await confirmSheet(
    $("btn-wipe"),
    n === 1 ? t("Die gespeicherte Zählung löschen?") : t("Alle {n} gespeicherten Zählungen löschen?", { n }),
    (n === 1
      ? t("Die Zählung vom {when} über {sum} wird gelöscht.", { when: whenText(history[0]), sum: fmt(history[0].total, entryCurrency(history[0])) })
      : t("Alle {n} Zählungen werden gelöscht.", { n })) +
      cloudNote() + " " + t("Wenn du sie noch brauchst, sichere sie vorher mit „Alle Zählungen exportieren“."),
    n === 1 ? t("Zählung löschen") : t("Alle {n} löschen", { n })
  );
  if (!ok) return;
  deleteEntries(ids, t(n === 1 ? "Zählung gelöscht" : "Alle Zählungen gelöscht"));
});

// ---- Start ----
$("app-version").textContent = __APP_VERSION__;
try {
  const theme = localStorage.getItem(THEME_KEY);
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch (e) { /* egal */ }

/// Die laufende Zählung vom letzten Mal, auch aus Version 1.2 und älter.
async function loadDraft() {
  const d = await load(DRAFT_KEY, {});
  const clean = (b) => {
    const out = { ...emptyBoard(), ...b };
    return out.counts && out.rolls && typeof out.counts === "object" && typeof out.rolls === "object" ? out : emptyBoard();
  };
  if (d.board) {
    if (d.editing && d.editing.id && CURRENCIES[d.cur]) {
      cur = CURRENCIES[d.cur];
      editing = { old: [], ...d.editing, parked: clean(d.editing.parked) };
    } else if (CURRENCIES[d.cur]) {
      // Nur verschieden, wenn die Einstellungen verloren gingen: Die Zählung ist wichtiger.
      cur = CURRENCIES[d.cur];
      settings.currency = d.cur;
    }
    board = clean(d.board);
    return;
  }
  const old = await load(OLD_DRAFT_KEY, {});
  // Stückelungen, die es in dieser Version nicht mehr gibt, zählten sonst unsichtbar mit.
  const listed = new Set(cur.notes.concat(cur.coins).map((x) => String(x.c)));
  board.counts = Object.fromEntries(Object.entries(old).filter(([c]) => listed.has(c)));
}

(async () => {
  let stored, region;
  [history, tombstones, stored, region] = await Promise.all([
    load(HIST_KEY, []), load(TOMB_KEY, {}), load(SETTINGS_KEY, {}),
    // Nur für die Sprache, deshalb darf der Verlauf nicht darauf warten.
    isNative ? Promise.race([Region.get().catch(() => ({})), new Promise((done) => setTimeout(() => done({}), 1000))]) : {},
  ]);
  settings = { ...DEFAULT_SETTINGS, ...stored };
  if (!settings.hidden || typeof settings.hidden !== "object") settings.hidden = {};
  history = history.filter((h) => h && h.id && h.at);
  cur = home();
  await loadDraft();
  deviceLang = region.language || deviceLang;
  setCloudWanted(settings.cloud);
  applyTheme();
  loaded = true;
  applyLang();
  followEdit();
  document.documentElement.classList.add("ready");

  onCloudChange((full) => {
    if (full) setCloudFull(true);
    else syncNow(true);
  });
  await refreshCloud();
  cleanExports().catch(() => {});
})();
// Klemmt das Laden, steht die Seite trotzdem schon in der richtigen Sprache da.
let lastLang;
try { lastLang = localStorage.getItem(LANG_KEY); } catch (e) { /* egal */ }
applyLang(lastLang || undefined);
