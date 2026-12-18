import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "./style.css";
import { Preferences } from "@capacitor/preferences";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Capacitor, registerPlugin } from "@capacitor/core";
import {
  initCloud, cloudEnabled, cloudAvailable, setCloudWanted,
  cloudRead, cloudWrite, onCloudChange, mergeStates, sameItems,
} from "./cloud.js";
import { buildCsv, buildText, buildPdf, csvFileName, shareFile, shareText } from "./export.js";
import {
  CURRENCIES, CURRENCY_CODES, getCurrency, formatMoney, denomName as curDenomName, denomLabel,
  parseMoney as curParseMoney, moneyText as curMoneyText, rescale,
} from "./currencies.js";

// Eigenes kleines Plugin (MainViewController.swift): stellt das ganze Fenster
// auf Hell/Dunkel, damit auch Statusleiste und Tastatur mitziehen.
const Appearance = registerPlugin("Appearance");
const Confirm = registerPlugin("Confirm");
const Review = registerPlugin("Review");

const DRAFT_KEY = "zaehlbrett.draft.v1";
const HIST_KEY = "zaehlbrett.history.v1";
// Gelöschte Einträge müssen gelöscht bleiben, sonst holt der Abgleich sie zurück.
const TOMB_KEY = "zaehlbrett.tombstones.v1";
const SETTINGS_KEY = "zaehlbrett.settings.v1";
// Kopie der Darstellung im localStorage: der ist sofort lesbar, so blitzt beim
// Start nicht kurz die falsche Farbe auf.
const THEME_KEY = "zaehlbrett.theme";
// Wie oft schon gespeichert wurde – für die Bitte um eine Bewertung.
const SAVES_KEY = "zaehlbrett.saves.v1";
const DEFAULT_SETTINGS = { float: 0, cloud: true, haptics: true, theme: "auto", currency: "EUR" };

// Die gewählte Währung. Gespeicherte Zählungen merken sich ihre eigene
// (`cur`), die wird beim Anzeigen und Teilen verwendet.
let cur = CURRENCIES.EUR;
const fmt = (minor, c = cur) => formatMoney(c, minor);
const denomName = (d, c = cur) => curDenomName(c, d);
const entryCur = (h) => getCurrency(h.cur);
const $ = (id) => document.getElementById(id);
const isNative = Capacitor.isNativePlatform();

// ---- Speicher: auf dem iPhone über Preferences (UserDefaults), im Browser localStorage ----
async function load(key, fallback) {
  try {
    const { value } = await Preferences.get({ key });
    return value ? JSON.parse(value) : fallback;
  } catch (e) {
    return fallback;
  }
}
function save(key, data) {
  Preferences.set({ key, value: JSON.stringify(data) }).catch(() => {});
}
function tap(style = ImpactStyle.Light) {
  if (isNative && settings.haptics) Haptics.impact({ style }).catch(() => {});
}

let settings = { ...DEFAULT_SETTINGS };
let counts = {};
// Erst nach dem Laden speichern, sonst überschreibt der leere Startzustand den Entwurf.
let loaded = false;
let history = [];
let tombstones = {};
let openId = null;

function totals(c) {
  let notes = 0, coins = 0, noteCount = 0, coinCount = 0;
  cur.notes.forEach((d) => { const n = c[d.c] || 0; notes += n * d.c; noteCount += n; });
  cur.coins.forEach((d) => { const n = c[d.c] || 0; coins += n * d.c; coinCount += n; });
  return { notes, coins, noteCount, coinCount, total: notes + coins };
}

// ---- Zeilen ----
let inputs = [];
let rows = [];
function buildRow(d, isNote) {
  const row = document.createElement("div");
  row.className = "row";
  const badge = document.createElement("div");
  if (isNote) {
    badge.className = (d.ink ? "note ink" : "note") + (denomLabel(cur, d, true).length > 4 ? " long" : "");
    badge.style.background = `linear-gradient(115deg, ${d.hi} 0%, ${d.color} 45%, ${d.lo} 100%)`;
    if (d.ink) badge.style.color = d.ink;
  }
  else { badge.className = "coin " + d.cls; }
  badge.textContent = denomLabel(cur, d, isNote);
  badge.setAttribute("aria-hidden", "true");

  const step = document.createElement("div");
  step.className = "stepper";
  const minus = document.createElement("button");
  minus.type = "button"; minus.textContent = "−";
  minus.setAttribute("aria-label", denomName(d) + " eins weniger");
  const inp = document.createElement("input");
  inp.id = "cnt-" + d.c; inp.inputMode = "numeric"; inp.pattern = "[0-9]*"; inp.autocomplete = "off";
  inp.setAttribute("enterkeyhint", "next"); inp.placeholder = "0";
  inp.setAttribute("aria-label", "Anzahl " + denomName(d));
  const plus = document.createElement("button");
  plus.type = "button"; plus.textContent = "+";
  plus.setAttribute("aria-label", denomName(d) + " eins mehr");
  step.append(minus, inp, plus);
  const amt = document.createElement("div");
  amt.className = "amount num";

  const set = (n) => { counts[d.c] = Math.max(0, Math.min(999999, n | 0)); tap(); update(); };
  minus.addEventListener("click", () => set((counts[d.c] || 0) - 1));
  plus.addEventListener("click", () => set((counts[d.c] || 0) + 1));
  inp.addEventListener("focus", () => inp.select());
  inp.addEventListener("input", () => {
    const v = inp.value.replace(/\D/g, "");
    if (v !== inp.value) inp.value = v;
    counts[d.c] = v === "" ? 0 : Math.min(999999, parseInt(v, 10));
    update(true);
  });
  inp.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const next = inputs[inputs.indexOf(inp) + 1];
    if (next) next.focus(); else inp.blur();
  });
  inputs.push(inp);
  row.append(badge, step, amt);
  rows.push({ row, inp, amt, d });
  return row;
}
/// Baut die Zeilen für die gewählte Währung (neu, wenn sie gewechselt wird).
function buildRows() {
  inputs = []; rows = [];
  $("list-notes").textContent = "";
  $("list-coins").textContent = "";
  cur.notes.forEach((d) => $("list-notes").append(buildRow(d, true)));
  cur.coins.forEach((d) => $("list-coins").append(buildRow(d, false)));
}
buildRows();

function sumLine(el, count, cents) {
  el.textContent = count + " Stk · ";
  const b = document.createElement("b");
  b.textContent = fmt(cents);
  el.append(b);
}

function update(fromTyping) {
  const t = totals(counts);
  rows.forEach((r) => {
    const n = counts[r.d.c] || 0;
    if (!fromTyping || document.activeElement !== r.inp) r.inp.value = n ? String(n) : "";
    r.amt.textContent = fmt(n * r.d.c);
    r.row.classList.toggle("zero", n === 0);
  });
  $("total").textContent = fmt(t.total);
  $("bar-total").textContent = fmt(t.total);
  $("split-notes").textContent = fmt(t.notes);
  $("split-coins").textContent = fmt(t.coins);
  sumLine($("sum-notes"), t.noteCount, t.notes);
  sumLine($("sum-coins"), t.coinCount, t.coins);
  // Erst wenn gezählt wird: vorher stünde da „Einnahmen −150,00 €“.
  const showFloat = !!settings.float && t.total > 0;
  $("float-line").hidden = !showFloat;
  if (showFloat) {
    $("float-amt").textContent = fmt(settings.float);
    $("takings").textContent = fmt(t.total - settings.float);
  }
  if (loaded) save(DRAFT_KEY, counts);
}

// ---- Neu zählen ----
/// Rückfrage im iOS-Stil: natives Aktionsblatt, das am angetippten Knopf hängt
/// (MainViewController.swift). Im Browser reicht das einfache confirm().
async function confirmSheet(anchor, title, message, confirmLabel) {
  if (!isNative) return window.confirm(title + "\n\n" + message);
  const r = anchor.getBoundingClientRect();
  try {
    const { confirmed } = await Confirm.ask({
      title, message, confirm: confirmLabel, x: r.left, y: r.top, w: r.width, h: r.height,
    });
    return !!confirmed;
  } catch (e) {
    return false;
  }
}

// Rückfrage über das Aktionsblatt; danach noch ein paar Sekunden „Rückgängig“.
$("btn-reset-top").addEventListener("click", async () => {
  if (totals(counts).total === 0) { toast("Es ist noch nichts gezählt"); return; }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  const ok = await confirmSheet(
    $("btn-reset-top"),
    "Neu zählen?",
    "Alle Stückzahlen werden auf 0 gesetzt. Gespeicherte Zählungen bleiben erhalten.",
    "Zählung leeren"
  );
  if (!ok) return;
  const before = { ...counts };
  counts = {};
  update();
  tap(ImpactStyle.Medium);
  toast("Alles auf 0 gesetzt", "Rückgängig", () => {
    counts = before;
    update();
    toast("Zählung wiederhergestellt");
  });
});

let toastTimer;
/// Kurzer Hinweis unten. Mit `actionLabel` bekommt er einen Knopf (z. B.
/// „Rückgängig“) und bleibt etwas länger stehen, damit man ihn erwischt.
let toastClose = null;
/// `onClose` läuft, wenn der Hinweis verschwindet, ohne dass der Knopf
/// getippt wurde: nach Ablauf der Zeit oder weil ein neuer Hinweis kommt.
function toast(msg, actionLabel, onAction, onClose) {
  const prevClose = toastClose;
  toastClose = onClose || null;
  if (prevClose) prevClose();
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
      el.hidden = true;
      clearTimeout(toastTimer);
      toastClose = null;
      onAction();
    });
    el.append(b);
  }
  el.classList.toggle("has-action", !!actionLabel);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
    const close = toastClose;
    toastClose = null;
    if (close) close();
  }, actionLabel ? 7000 : 2200);
}

// ---- Gespeicherte Zählungen ----
function breakdown(h) {
  const c = entryCur(h);
  const counts = h.counts || {};
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };
  const wrap = el("div", "bd");
  // Scheine und Münzen als eigene Blöcke wie oben beim Zählen: Stückelung,
  // Stückzahl, Betrag. Auf dem iPad stehen die Blöcke nebeneinander.
  [["Scheine", c.notes, h.notes], ["Münzen", c.coins, h.coins]].forEach(([name, list, subtotal]) => {
    const used = list.filter((d) => counts[d.c]);
    if (!used.length) return;
    const g = el("div", "bd-group");
    const head = el("div", "bd-head");
    head.append(el("span", "", name), el("span", "num", fmt(subtotal, c)));
    g.append(head);
    used.forEach((d) => {
      const n = counts[d.c];
      g.append(el("span", "bd-d", denomName(d, c)), el("span", "bd-n num", n + " Stk"), el("span", "bd-a num", fmt(n * d.c, c)));
    });
    wrap.append(g);
  });
  if (h.float) {
    const f = el("div", "bd-foot");
    f.append(
      el("span", "", "Abzgl. Wechselgeld"), el("span", "num", "− " + fmt(h.float, c)),
      el("span", "", "Einnahmen"), el("span", "bd-a num", fmt(h.total - h.float, c))
    );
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

function renderHistory() {
  const box = $("history");
  box.textContent = "";
  $("hist-count").textContent = history.length ? String(history.length) : "";
  if (!history.length) {
    const e = document.createElement("div");
    e.className = "empty";
    e.textContent = "Noch nichts gespeichert. Wenn du fertig gezählt hast, tippe unten auf „Speichern“.";
    box.append(e);
    return;
  }
  history.forEach((h) => {
    const item = document.createElement("div");
    item.className = "hist-item";
    const head = document.createElement("button");
    head.type = "button"; head.className = "hist-head";
    head.setAttribute("aria-expanded", String(openId === h.id));
    const d = new Date(h.at);
    const title = document.createElement("span");
    title.textContent =
      d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }) +
      ", " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
    const sub = document.createElement("small");
    const hc = entryCur(h);
    sub.textContent = "Scheine " + fmt(h.notes, hc) + " · Münzen " + fmt(h.coins, hc);
    const right = document.createElement("span");
    right.className = "ht num"; right.textContent = fmt(h.total, hc);
    head.append(title, right, sub);
    head.addEventListener("click", () => { openId = openId === h.id ? null : h.id; renderHistory(); });
    item.append(head);

    if (openId === h.id) {
      const body = document.createElement("div");
      body.className = "hist-body";
      const act = document.createElement("div");
      act.className = "actions";
      act.append(
        smallBtn("Teilen", "", () => shareEntryText(h)),
        smallBtn("PDF", "", (e) => shareEntryPdf(h, e.currentTarget)),
        smallBtn("Löschen", "danger push-right", (e) => askDeleteOne(h, e.currentTarget))
      );
      body.append(breakdown(h), act);
      item.append(body);
    }
    box.append(item);
  });
}

$("btn-save").addEventListener("click", () => {
  commitDelete();
  const t = totals(counts);
  if (t.total === 0) { toast("Es ist noch nichts gezählt"); return; }
  const at = Date.now();
  const entry = { id: String(at), at, cur: cur.code, counts: { ...counts }, total: t.total, notes: t.notes, coins: t.coins };
  if (settings.float) entry.float = settings.float;
  history.unshift(entry);
  save(HIST_KEY, history);
  tap(ImpactStyle.Medium);
  renderHistory();
  // Danach beginnt die nächste Zählung bei 0 – die gespeicherte steht unten im Verlauf.
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  counts = {};
  update();
  window.scrollTo({ top: 0, behavior: "smooth" });
  toast(fmt(t.total) + " gespeichert");
  syncNow();
  askForReview();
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
const whenText = (h) => {
  const d = new Date(h.at);
  return d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }) +
    ", " + d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
};
const cloudNote = () => (cloudEnabled() ? " Das gilt auch für deine anderen Geräte mit iCloud." : "");

function deleteEntries(ids, msg) {
  commitDelete();
  const removed = history.filter((h) => ids.has(h.id));
  if (!removed.length) return;
  history = history.filter((h) => !ids.has(h.id));
  pendingDel = { removed };
  openId = null;
  renderHistory();
  renderSettings();
  tap(ImpactStyle.Medium);
  toast(msg, "Rückgängig", () => {
    const back = pendingDel ? pendingDel.removed : [];
    pendingDel = null;
    history = history.concat(back).sort((a, b) => b.at - a.at);
    renderHistory();
    renderSettings();
    toast(back.length === 1 ? "Zählung wiederhergestellt" : "Zählungen wiederhergestellt");
    syncNow();
  }, commitDelete);
}

function commitDelete() {
  if (!pendingDel) return;
  const now = Date.now();
  pendingDel.removed.forEach((h) => { tombstones[h.id] = now; });
  pendingDel = null;
  save(HIST_KEY, history);
  save(TOMB_KEY, tombstones);
  syncNow();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") commitDelete();
});

async function askDeleteOne(h, btn) {
  const ok = await confirmSheet(
    btn,
    "Zählung löschen?",
    "Die Zählung vom " + whenText(h) + " über " + fmt(h.total, entryCur(h)) + " wird gelöscht." + cloudNote(),
    "Zählung löschen"
  );
  if (ok) deleteEntries(new Set([h.id]), "Zählung gelöscht");
}

// ---- Export ----
async function shareEntryText(h) {
  try {
    const res = await shareText("Kassenzählung", buildText(h));
    if (res === "copied") toast("Aufstellung kopiert");
  } catch (e) {
    toast("Teilen hat nicht geklappt");
  }
}

async function shareEntryPdf(h, btn) {
  if (btn) btn.disabled = true;
  try {
    const { base64, fileName } = await buildPdf(h, __APP_VERSION__);
    await shareFile({ fileName, base64, mime: "application/pdf", title: "Kassenbericht" });
  } catch (e) {
    toast("PDF hat nicht geklappt");
  } finally {
    if (btn) btn.disabled = false;
  }
}

$("btn-export").addEventListener("click", async () => {
  if (!history.length) { toast("Es ist nichts gespeichert"); return; }
  try {
    await shareFile({
      fileName: csvFileName(), text: buildCsv(history),
      mime: "text/csv", title: "Zählbrett – alle Zählungen",
    });
  } catch (e) {
    toast("Export hat nicht geklappt");
  }
});

// ---- iCloud-Abgleich ----
// Lokal ist die Wahrheit: gespeichert wird immer sofort auf dem Gerät, der
// Abgleich kommt obendrauf. Fällt iCloud aus oder ist keins angemeldet, merkt
// man beim Zählen nichts davon.
const localState = () => ({ items: history, tombstones });

async function syncNow(announce) {
  if (!cloudEnabled()) return;
  // Während „Rückgängig“ noch geht, nicht abgleichen: iCloud würde die
  // ausgeblendeten Zählungen sonst sofort wieder hereinholen.
  if (pendingDel) return;
  const mine = localState();
  const merged = mergeStates(mine, await cloudRead());
  if (!sameItems(merged, mine)) {
    const added = merged.items.length - history.length;
    history = merged.items;
    tombstones = merged.tombstones;
    save(HIST_KEY, history);
    save(TOMB_KEY, tombstones);
    renderHistory();
    if (announce && added > 0) {
      toast(added === 1 ? "Eine Zählung aus iCloud übernommen" : added + " Zählungen aus iCloud übernommen");
    }
  }
  await cloudWrite(merged);
}

function storageNote() {
  if (cloudEnabled()) return "Auf diesem Gerät gespeichert und über iCloud abgeglichen.";
  if (isNative && cloudAvailable()) return "Gespeichert nur auf diesem Gerät. Der iCloud-Abgleich ist ausgeschaltet.";
  if (isNative) return "Gespeichert nur auf diesem Gerät. Für den Abgleich in den iPhone-Einstellungen bei iCloud anmelden.";
  return "Gespeichert nur in diesem Browser.";
}

// ---- Einstellungen ----
function saveSettings() { save(SETTINGS_KEY, settings); }

function applyTheme() {
  const t = settings.theme;
  if (t === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try { localStorage.setItem(THEME_KEY, t); } catch (e) { /* egal */ }
  if (isNative) Appearance.set({ style: t }).catch(() => {});
}

const parseMoney = (text) => curParseMoney(cur, text);
const moneyText = (minor) => curMoneyText(cur, minor);

// Auswahlliste der Währungen
CURRENCY_CODES.forEach((code) => {
  const o = document.createElement("option");
  o.value = code;
  o.textContent = CURRENCIES[code].name + " (" + CURRENCIES[code].sym + ")";
  $("set-currency").append(o);
});

function renderSettings() {
  $("set-currency").value = cur.code;
  $("float-sym").textContent = cur.sym;
  $("set-float").placeholder = moneyText(0) || (cur.decimals ? "0,00" : "0");
  $("set-float").value = moneyText(settings.float);
  const cloud = $("set-cloud");
  cloud.disabled = !cloudAvailable();
  cloud.checked = cloudAvailable() && settings.cloud;
  $("cloud-hint").textContent = !isNative
    ? "Nur in der App auf iPhone und iPad"
    : cloudAvailable()
      ? "Gespeicherte Zählungen auf allen deinen Geräten"
      : "Auf diesem Gerät ist keine iCloud angemeldet";
  const hap = $("set-haptics");
  hap.disabled = !isNative;
  hap.checked = isNative && settings.haptics;
  $("set-theme").querySelectorAll("button").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.v === settings.theme));
  });
}

function openSettings() {
  renderSettings();
  $("settings").hidden = false;
  $("settings").scrollTop = 0;
  document.body.classList.add("sheet-open");
  // Fokus aufs Blatt selbst (für VoiceOver), ohne sichtbaren Ring am Fertig-Knopf.
  $("settings").focus({ preventScroll: true });
}
function closeSettings() {
  if (document.activeElement === $("set-float")) $("set-float").blur();
  $("settings").hidden = true;
  document.body.classList.remove("sheet-open");
}
$("btn-settings").addEventListener("click", openSettings);
$("settings-done").addEventListener("click", closeSettings);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("settings").hidden) closeSettings();
});

$("set-float").addEventListener("input", () => {
  settings.float = parseMoney($("set-float").value);
  saveSettings();
  update();
});
const tidyFloat = () => { $("set-float").value = moneyText(settings.float); };
$("set-float").addEventListener("blur", tidyFloat);
$("set-float").addEventListener("change", tidyFloat);
$("set-float").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("set-float").blur(); } });

// Währung wechseln: die Stückelungen passen nicht mehr zur laufenden Zählung,
// deshalb vorher fragen und die Zählung leeren. Gespeicherte Zählungen behalten
// ihre Währung.
$("set-currency").addEventListener("change", async () => {
  const sel = $("set-currency");
  const next = getCurrency(sel.value);
  if (next === cur) return;
  if (totals(counts).total > 0) {
    const ok = await confirmSheet(
      sel,
      "Währung auf " + next.name + " umstellen?",
      "Die laufende Zählung über " + fmt(totals(counts).total) + " wird dabei geleert. Gespeicherte Zählungen bleiben erhalten.",
      "Umstellen"
    );
    if (!ok) { sel.value = cur.code; return; }
  }
  settings.float = rescale(settings.float, cur, next);
  cur = next;
  settings.currency = cur.code;
  saveSettings();
  counts = {};
  buildRows();
  update();
  renderSettings();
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
$("set-theme").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (!b) return;
  settings.theme = b.dataset.v;
  saveSettings();
  applyTheme();
  renderSettings();
});

$("btn-wipe").addEventListener("click", async () => {
  if (!history.length) { toast("Es ist nichts gespeichert"); return; }
  const n = history.length;
  const sum = history.reduce((acc, h) => acc + h.total, 0);
  const ok = await confirmSheet(
    $("btn-wipe"),
    n === 1 ? "Die gespeicherte Zählung löschen?" : "Alle " + n + " gespeicherten Zählungen löschen?",
    (n === 1
      ? "Die Zählung vom " + whenText(history[0]) + " über " + fmt(sum, entryCur(history[0])) + " wird gelöscht."
      : "Alle " + n + " Zählungen werden gelöscht.") +
      cloudNote() + " Wenn du sie noch brauchst, sichere sie vorher mit „Alle Zählungen exportieren“.",
    n === 1 ? "Zählung löschen" : "Alle " + n + " löschen"
  );
  if (!ok) return;
  deleteEntries(new Set(history.map((h) => h.id)), n === 1 ? "Zählung gelöscht" : "Alle Zählungen gelöscht");
});

// ---- Start ----
$("today").textContent = new Date().toLocaleDateString("de-DE", {
  weekday: "long", day: "numeric", month: "long", year: "numeric",
});
$("app-version").textContent = __APP_VERSION__;
$("storage-note").textContent = "Gespeichert nur auf diesem Gerät.";
try {
  const t = localStorage.getItem(THEME_KEY);
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
} catch (e) { /* egal */ }

(async () => {
  let stored;
  [counts, history, tombstones, stored] = await Promise.all([
    load(DRAFT_KEY, {}), load(HIST_KEY, []), load(TOMB_KEY, {}), load(SETTINGS_KEY, {}),
  ]);
  settings = { ...DEFAULT_SETTINGS, ...stored };
  cur = getCurrency(settings.currency);
  if (cur.code !== "EUR") buildRows();
  setCloudWanted(settings.cloud);
  applyTheme();
  loaded = true;
  update();
  renderHistory();

  await initCloud();
  $("storage-note").textContent = storageNote();
  onCloudChange(() => syncNow(true));
  await syncNow(true);
})();
update();
renderHistory();
