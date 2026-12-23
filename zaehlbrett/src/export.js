// Export: Tabelle (CSV) aller Zählungen, eine Zählung als Text, als PDF-Kassenbericht.
//
// In der App geht alles über das iOS-Teilen-Menü (Mail, Nachrichten, Dateien,
// AirDrop, Drucken). Im Browser wird die Datei heruntergeladen bzw. der Text
// über das Teilen des Browsers oder die Zwischenablage weitergegeben.
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";

const isNative = Capacitor.isNativePlatform();

import { CURRENCY_CODES, entryCurrency, entryDenoms, formatMoney, plainMoney, denomName, rollWord } from "./currencies.js";
import { takings, difference } from "./calc.js";
import { t, lang, locale } from "./i18n.js";

const pad = (n) => String(n).padStart(2, "0");
const dateDE = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
/// Kurzes Datum: „05.06.2026“, englisch „5 Jun 2026“ (05/06 wäre in den USA der 6. Mai).
export const dateText = (d) => (lang === "de" ? dateDE(d) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));
const timeDE = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
const longDate = (d) =>
  d.toLocaleDateString(locale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// ---- CSV ----
// Eine Spalte je Stückelung aller Währungen, die in den Zählungen vorkommen
// (bei nur Euro also wie in 1.1). Die Beträge stehen ohne Zeichen da, die
// Spalte „Währung“ sagt, worin. Neue Spalten stehen immer hinten, damit eigene
// Auswertungen aus älteren Versionen ihre behalten.
//
// Tabellenprogramme lesen Zahlen nach der Region des Geräts: „12,50“ ist in der
// Schweiz Text. `region` kommt aus MainViewController.swift, z. B.
// { code: "CH", decimal: "." }.
export function buildCsv(history, region = {}) {
  const point = region.decimal === ".";
  // Mit Dezimalpunkt trennt ein Komma die Spalten, nur in der Schweiz nicht.
  const sep = point && !["CH", "LI"].includes(region.code) ? "," : ";";
  const codes = [...new Set(history.map((h) => entryCurrency(h).code))];
  const used = CURRENCY_CODES.filter((c) => codes.includes(c)).concat(codes.filter((c) => !CURRENCY_CODES.includes(c)));
  const cols = [];
  used.forEach((code) => {
    const own = history.filter((h) => entryCurrency(h).code === code);
    const cur = entryCurrency(own[0]);
    const all = new Map();
    own.forEach((h) => { const s = entryDenoms(h); s.notes.concat(s.coins).forEach((d) => all.set(d.c, d)); });
    const denoms = [...all.values()].sort((a, b) => b.c - a.c);
    // Bei mehreren Währungen den Code dazu, sonst gäbe es z. B. „10 kr“ doppelt (SEK, NOK).
    const tag = used.length > 1 ? " (" + code + ")" : "";
    denoms.forEach((d) => cols.push({ code, d, label: t("Anzahl {name}", { name: denomName(cur, d) }) + tag }));
  });
  const head = [t("Datum"), t("Uhrzeit"), ...cols.map((x) => x.label),
    t("Scheine"), t("Münzen"), t("Gesamt"), t("Wechselgeld"), t("Einnahmen"), t("Währung"),
    t("Name"), t("Soll laut Kasse"), t("Differenz"), t("Notiz")];
  // Freier Text darf Trennzeichen enthalten. Das ' davor hält Numbers und Excel
  // davon ab, „- 20 € für Eis“ als Formel zu lesen.
  const free = (v) => {
    const s = String(v || "").replace(/\s*\n\s*/g, " / ");
    return s && '"' + (/^[=+\-@]/.test(s) ? "'" : "") + s.replace(/"/g, '""') + '"';
  };
  const rows = history.map((h) => {
    const cur = entryCurrency(h);
    const d = new Date(h.at);
    const c = h.counts || {};
    const float = h.float || 0, diff = difference(h);
    const plain = (v) => plainMoney(cur, v, point ? "." : ",");
    // „25.11.2026“ verstehen nur Programme mit deutscher Schreibweise.
    return [sep === "," ? stamp(d).slice(0, 10) : dateDE(d), timeDE(d), ...cols.map((x) => (x.code === cur.code ? String(c[x.d.c] || 0) : "")),
      plain(h.notes), plain(h.coins), plain(h.total), plain(float), plain(takings(h)), cur.code,
      free(h.name), ...(diff === null ? ["", ""] : [plain(h.expected), plain(diff)]), free(h.note)];
  });
  // Das BOM am Anfang sorgt dafür, dass Umlaute und € nicht verstümmelt werden.
  return "﻿" + [head, ...rows].map((r) => r.join(sep)).join("\r\n") + "\r\n";
}

export const SITE_URL = "https://artcyc.app/zaehlbrett";

// ---- Text ----
export function buildText(h) {
  const cur = entryCurrency(h);
  const denoms = entryDenoms(h);
  const fmt = (v) => formatMoney(cur, v);
  const d = new Date(h.at);
  const c = h.counts || {};
  const lines = [t("Kassenzählung {date}, {time} Uhr", { date: dateText(d), time: timeDE(d) })];
  if (h.name) lines.push(h.name);
  lines.push("");
  const part = (title, list, sum) => {
    const used = list.filter((x) => c[x.c]);
    if (!used.length) return;
    lines.push(title);
    used.forEach((x) => lines.push(`${c[x.c]} × ${denomName(cur, x)} = ${fmt(c[x.c] * x.c)}` + rollNote(h, x)));
    lines.push(t("{title} gesamt: {sum}", { title, sum: fmt(sum) }), "");
  };
  part(t("Scheine"), denoms.notes, h.notes);
  part(t("Münzen"), denoms.coins, h.coins);
  const line = (name, value) => lines.push(name + ": " + value);
  line(t("Gesamtsumme"), fmt(h.total));
  if (h.float) {
    line(t("Abzgl. Wechselgeld"), fmt(h.float));
    line(t("Einnahmen"), fmt(takings(h)));
  }
  const diff = difference(h);
  if (diff !== null) {
    line(t("Soll laut Kasse"), fmt(h.expected));
    line(t("Differenz"), signed(diff, fmt));
  }
  if (h.note) lines.push("", h.note);
  lines.push("", t("Gezählt mit Zählbrett") + " – " + SITE_URL);
  return lines.join("\n");
}

const signed = (diff, fmt) => (diff > 0 ? "+" : "") + fmt(diff);
/// „ (davon 2 Rollen je 25)“
const rollNote = (h, x) => {
  const n = x.roll && h.rolls && h.rolls[x.c];
  return n ? " (" + t("davon {n} {roll} je {size}", { n, roll: rollWord(entryCurrency(h), n), size: x.roll }) + ")" : "";
};

// ---- PDF ----
// Buchstaben, die sich nicht in Grundbuchstabe und Häkchen zerlegen lassen.
const LATIN = { ł: "l", Ł: "L", ı: "i", đ: "d", Đ: "D", œ: "oe", Œ: "Oe" };
export async function buildPdf(h, version) {
  const cur = entryCurrency(h);
  const denoms = entryDenoms(h);
  // jsPDF erst bei Bedarf laden: hält den Start der App schnell.
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const d = new Date(h.at);
  const c = h.counts || {};
  const L = 20, R = 190, W = R - L;
  const green = [14, 106, 85], ink = [22, 32, 27], grey = [110, 120, 115], line = [215, 222, 218];
  // Die Standardschrift kennt nur westeuropäische Zeichen: „−“ wird zum
  // normalen Minus, ł, ı und č verlieren ihr Häkchen (zł → zl, Kč → Kc). Was dann
  // noch fremd ist (Emojis im Namen), fällt weg.
  const safe = (text) => text.replace(/−/g, "-").replace(/[łŁıđĐœŒ]/g, (ch) => LATIN[ch]).replace(/[\u00a0\u202f]/g, " ")
    .replace(/[^\x00-\xff]/g, (ch) => ch.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))
    .replace(/[^\n\x20-\x7e\xa0-\xff€„“”‚‘’–—…•]/g, "").replace(/ {2,}/g, " ").trim();
  const money = (v) => safe(formatMoney(cur, v));

  // jsPDF kennt die Breite von „€“ nicht und schriebe die Zahl dahinter mitten
  // hinein. Deshalb Stück für Stück. 0,744 Geviert breit ist es in Apples Helvetica,
  // andere Programme zeichnen es etwas schmaler.
  const euro = () => (doc.getFontSize() * 0.744) / doc.internal.scaleFactor;
  const widthOf = (text) => text.split("€").reduce((w, part) => w + doc.getTextWidth(part), 0) + (text.split("€").length - 1) * euro();
  const put = (text, x, yy, right) => {
    if (right) x -= widthOf(text);
    text.split("€").forEach((part, i) => {
      if (i) { doc.text("€", x, yy); x += euro(); }
      if (part) { doc.text(part, x, yy); x += doc.getTextWidth(part); }
    });
  };

  doc.setProperties({ title: `${t("Kassenbericht")} ${dateText(d)}`, creator: "Zählbrett" });

  // Kopf
  doc.setFillColor(...green);
  doc.rect(0, 0, 210, 6, "F");
  doc.setFont("helvetica", "bold").setFontSize(22).setTextColor(...ink);
  doc.text(t("Kassenbericht"), L, 26);
  doc.setFontSize(12).setTextColor(...green);
  doc.text("Zählbrett", R, 26, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(11).setTextColor(...grey);
  doc.text(safe(t("{date}, {time} Uhr", { date: longDate(d), time: timeDE(d) })), L, 34);
  if (h.edited) {
    const e = new Date(h.edited);
    doc.setFontSize(9).text(t("Zuletzt geändert am {when}", { when: t("{date}, {time} Uhr", { date: dateText(e), time: timeDE(e) }) }), R, 34, { align: "right" });
  }
  const name = safe(h.name || "");
  doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...ink);
  put(name, L, 41);

  // Tabelle
  let y = 48;
  const colCount = 120, colAmt = R;
  const rule = (yy, color = line, w = 0.2) => { doc.setDrawColor(...color).setLineWidth(w).line(L, yy, R, yy); };
  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(...grey);
  doc.text(t("STÜCKELUNG"), L, y);
  doc.text(t("ANZAHL"), colCount, y, { align: "right" });
  doc.text(t("BETRAG"), colAmt, y, { align: "right" });
  y += 3; rule(y, ink, 0.4); y += 6;

  const section = (title, list, sum) => {
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...green);
    doc.text(title, L, y); y += 6.5;
    list.forEach((x) => {
      const n = c[x.c] || 0;
      doc.setFont("helvetica", n ? "bold" : "normal").setFontSize(11).setTextColor(...(n ? ink : grey));
      const label = safe(denomName(cur, x));
      put(label, L + 4, y);
      const inRolls = rollNote(h, x);
      if (inRolls) {
        const at = L + 6 + widthOf(label);
        doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...grey).text(inRolls.trim(), at, y);
        doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...ink);
      }
      doc.text(String(n), colCount, y, { align: "right" });
      put(money(n * x.c), colAmt, y, true);
      y += 2.6; rule(y); y += 4.4;
    });
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...ink);
    doc.text(t("Summe {title}", { title }), L + 4, y);
    put(money(sum), colAmt, y, true);
    y += 9;
  };
  section(t("Scheine"), denoms.notes, h.notes);
  section(t("Münzen"), denoms.coins, h.coins);

  // Summen
  const diff = difference(h);
  rule(y - 4, ink, 0.4);
  doc.setFillColor(232, 244, 238);
  doc.roundedRect(L, y - 1, W, 14 + (h.float ? 16 : 0) + (diff !== null ? 16 : 0), 2, 2, "F");
  const sumRow = (name, value, bold, size, color) => {
    y += 8;
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size).setTextColor(...color);
    doc.text(name, L + 5, y);
    put(value, R - 5, y, true);
  };
  sumRow(t("Gesamtsumme Bargeld"), money(h.total), true, 14, ink);
  if (h.float) {
    sumRow(t("Abzgl. Wechselgeld"), "- " + money(h.float), false, 11, grey);
    sumRow(t("Einnahmen"), money(takings(h)), true, 13, green);
  }
  if (diff !== null) {
    sumRow(t("Soll laut Kasse"), money(h.expected), false, 11, grey);
    sumRow(t("Differenz"), signed(diff, money), true, 11, ink);
  }
  y += 5;

  // Notiz und Unterschrift. Passt beides nicht mehr aufs Blatt, kommt ein zweites.
  const note = safe(h.note || "");
  doc.setFont("helvetica", "normal").setFontSize(10);
  const noteLines = note ? doc.splitTextToSize(note, W) : [];
  if (y + (note ? 12 + noteLines.length * 4.6 : 0) + 14 > 277) {
    doc.addPage();
    doc.setFontSize(9).setTextColor(...grey);
    put([t("Kassenbericht"), dateText(d), name].filter(Boolean).join(" · "), L, 16);
    y = 20;
  }
  if (note) {
    y += 8;
    doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(...grey).text(t("NOTIZ"), L, y);
    y += 5;
    doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...ink);
    noteLines.forEach((text, i) => {
      if (i) y += 4.6;
      if (y > 275) { doc.addPage(); y = 20; }
      put(text, L, y);
    });
    if (y + 14 > 277) { doc.addPage(); y = 20; }
  }
  y = Math.max(y + 14, 250);
  doc.setDrawColor(...grey).setLineWidth(0.3);
  doc.line(L, y, L + 75, y);
  doc.line(R - 75, y, R, y);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...grey);
  doc.text(t("Gezählt von"), L, y + 5);
  doc.text(t("Datum, Unterschrift"), R - 75, y + 5);

  // Fuß, auf jeder Seite
  const site = SITE_URL.replace("https://", "");
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p).setFont("helvetica", "normal").setFontSize(8).setTextColor(...grey);
    doc.text(t("Erstellt mit Zählbrett {version} am {date}", { version, date: dateText(new Date()) }) + (pages > 1 ? ` · ${p}/${pages}` : ""), L, 287);
    doc.setTextColor(...green);
    // Rechtsbündig von Hand: mit align setzt jsPDF die Klickfläche daneben.
    doc.textWithLink(site, R - doc.getTextWidth(site), 287, { url: SITE_URL });
  }

  return { base64: doc.output("datauristring").split(",")[1], fileName: `${t("Kassenbericht").replace(" ", "-")}-${stamp(d)}.pdf` };
}

export const csvFileName = () => `${t("Zaehlbrett-Zaehlungen")}-${stamp(new Date()).slice(0, 10)}.csv`;

// ---- Weitergeben ----
function download(fileName, blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/// Räumt PDF- und CSV-Dateien früherer Exporte weg. Sonst blieben Kopien liegen,
/// auch wenn die Zählung längst gelöscht ist. Läuft beim Start und nicht gleich
/// nach dem Teilen, weil andere Apps die Datei dann noch lesen.
export async function cleanExports() {
  if (!isNative) return;
  const { files } = await Filesystem.readdir({ path: "", directory: Directory.Cache });
  for (const f of files) {
    if (!/^(Kassenbericht|Zaehlbrett-Zaehlungen|Cash-report|Zaehlbrett-counts)-.*\.(pdf|csv)$/.test(f.name)) continue;
    await Filesystem.deleteFile({ path: f.name, directory: Directory.Cache });
  }
}

/// Legt die Datei im Zwischenspeicher der App ab und öffnet das Teilen-Menü.
/// Gibt false zurück, wenn der Nutzer das Menü einfach schließt.
export async function shareFile({ fileName, text, base64, mime, title }) {
  if (!isNative) {
    const blob = base64
      ? new Blob([Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0))], { type: mime })
      : new Blob([text], { type: mime });
    download(fileName, blob);
    return true;
  }
  const { uri } = await Filesystem.writeFile(
    base64
      ? { path: fileName, data: base64, directory: Directory.Cache }
      : { path: fileName, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 }
  );
  return shareNative({ title, files: [uri] });
}

export async function shareText(title, text) {
  if (isNative) return shareNative({ title, text });
  if (navigator.share) {
    try { await navigator.share({ title, text }); return true; } catch (e) { return false; }
  }
  await navigator.clipboard.writeText(text);
  return "copied";
}

// iOS kann nur ein Teilen-Menü zeigen: ein zweiter Tipp währenddessen zählt nicht.
let sharing = false;
async function shareNative(opts) {
  if (sharing) return false;
  sharing = true;
  try {
    await Share.share({ dialogTitle: opts.title, ...opts });
    return true;
  } catch (e) {
    // Schließen ohne Auswahl meldet iOS als Fehler „Share canceled“ – kein echter Fehler.
    if (/cancel/i.test(String(e && e.message))) return false;
    throw e;
  } finally {
    sharing = false;
  }
}
