// Export: Tabelle (CSV) aller Zählungen, eine Zählung als Text, als PDF-Kassenbericht.
//
// In der App geht alles über das iOS-Teilen-Menü (Mail, Nachrichten, Dateien,
// AirDrop, Drucken). Im Browser wird die Datei heruntergeladen bzw. der Text
// über das Teilen des Browsers oder die Zwischenablage weitergegeben.
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";

const isNative = Capacitor.isNativePlatform();

import { CURRENCY_CODES, entryCurrency, entryDenoms, formatMoney, plainMoney, denomName } from "./currencies.js";

const pad = (n) => String(n).padStart(2, "0");
const dateDE = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
const timeDE = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
const longDate = (d) =>
  d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// ---- CSV ----
// Eine Spalte je Stückelung aller Währungen, die in den Zählungen vorkommen
// (bei nur Euro also wie in 1.1). Die Beträge stehen ohne Zeichen da, die
// letzte Spalte „Währung“ sagt, worin. Sie steht hinten, damit eigene
// Auswertungen aus älteren Versionen ihre Spalten behalten.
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
    denoms.forEach((d) => cols.push({ code, d, label: "Anzahl " + denomName(cur, d) + tag }));
  });
  const head = ["Datum", "Uhrzeit", ...cols.map((x) => x.label),
    "Scheine", "Münzen", "Gesamt", "Wechselgeld", "Einnahmen", "Währung"];
  const rows = history.map((h) => {
    const cur = entryCurrency(h);
    const d = new Date(h.at);
    const c = h.counts || {};
    const float = h.float || 0;
    const plain = (v) => plainMoney(cur, v, point ? "." : ",");
    // „25.11.2026“ verstehen nur Programme mit deutscher Schreibweise.
    return [sep === "," ? stamp(d).slice(0, 10) : dateDE(d), timeDE(d), ...cols.map((x) => (x.code === cur.code ? String(c[x.d.c] || 0) : "")),
      plain(h.notes), plain(h.coins), plain(h.total), plain(float), plain(h.total - float), cur.code];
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
  const lines = [`Kassenzählung ${dateDE(d)}, ${timeDE(d)} Uhr`, ""];
  const part = (title, list, sum) => {
    const used = list.filter((x) => c[x.c]);
    if (!used.length) return;
    lines.push(title);
    used.forEach((x) => lines.push(`${c[x.c]} × ${denomName(cur, x)} = ${fmt(c[x.c] * x.c)}`));
    lines.push(`${title} gesamt: ${fmt(sum)}`, "");
  };
  part("Scheine", denoms.notes, h.notes);
  part("Münzen", denoms.coins, h.coins);
  lines.push(`Gesamtsumme: ${fmt(h.total)}`);
  if (h.float) {
    lines.push(`Abzgl. Wechselgeld: ${fmt(h.float)}`, `Einnahmen: ${fmt(h.total - h.float)}`);
  }
  lines.push("", "Gezählt mit Zählbrett – " + SITE_URL);
  return lines.join("\n");
}

// ---- PDF ----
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
  // normalen Minus, ł und č verlieren ihr Häkchen (zł → zl, Kč → Kc).
  const safe = (t) => t.replace(/−/g, "-").replace(/ł/g, "l").replace(/č/g, "c").replace(/\u202f/g, " ");
  const money = (v) => safe(formatMoney(cur, v));

  doc.setProperties({ title: `Kassenbericht ${dateDE(d)}`, creator: "Zählbrett" });

  // Kopf
  doc.setFillColor(...green);
  doc.rect(0, 0, 210, 6, "F");
  doc.setFont("helvetica", "bold").setFontSize(22).setTextColor(...ink);
  doc.text("Kassenbericht", L, 26);
  doc.setFontSize(12).setTextColor(...green);
  doc.text("Zählbrett", R, 26, { align: "right" });
  doc.setFont("helvetica", "normal").setFontSize(11).setTextColor(...grey);
  doc.text(`${longDate(d)}, ${timeDE(d)} Uhr`, L, 34);

  // Tabelle
  let y = 48;
  const colCount = 120, colAmt = R;
  const rule = (yy, color = line, w = 0.2) => { doc.setDrawColor(...color).setLineWidth(w).line(L, yy, R, yy); };
  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(...grey);
  doc.text("STÜCKELUNG", L, y);
  doc.text("ANZAHL", colCount, y, { align: "right" });
  doc.text("BETRAG", colAmt, y, { align: "right" });
  y += 3; rule(y, ink, 0.4); y += 6;

  const section = (title, list, sum) => {
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...green);
    doc.text(title, L, y); y += 6.5;
    list.forEach((x) => {
      const n = c[x.c] || 0;
      doc.setFont("helvetica", n ? "bold" : "normal").setFontSize(11).setTextColor(...(n ? ink : grey));
      doc.text(safe(denomName(cur, x)), L + 4, y);
      doc.text(String(n), colCount, y, { align: "right" });
      doc.text(money(n * x.c), colAmt, y, { align: "right" });
      y += 2.6; rule(y); y += 4.4;
    });
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...ink);
    doc.text(`Summe ${title}`, L + 4, y);
    doc.text(money(sum), colAmt, y, { align: "right" });
    y += 9;
  };
  section("Scheine", denoms.notes, h.notes);
  section("Münzen", denoms.coins, h.coins);

  // Summen
  rule(y - 4, ink, 0.4);
  doc.setFillColor(232, 244, 238);
  const boxH = h.float ? 30 : 14;
  doc.roundedRect(L, y - 1, W, boxH, 2, 2, "F");
  y += 8;
  doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(...ink);
  doc.text("Gesamtsumme Bargeld", L + 5, y);
  doc.text(money(h.total), R - 5, y, { align: "right" });
  if (h.float) {
    y += 8;
    doc.setFont("helvetica", "normal").setFontSize(11).setTextColor(...grey);
    doc.text("Abzgl. Wechselgeld", L + 5, y);
    doc.text("- " + money(h.float), R - 5, y, { align: "right" });
    y += 8;
    doc.setFont("helvetica", "bold").setFontSize(13).setTextColor(...green);
    doc.text("Einnahmen", L + 5, y);
    doc.text(money(h.total - h.float), R - 5, y, { align: "right" });
  }

  // Unterschrift
  y = Math.max(y + 28, 250);
  doc.setDrawColor(...grey).setLineWidth(0.3);
  doc.line(L, y, L + 75, y);
  doc.line(R - 75, y, R, y);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...grey);
  doc.text("Gezählt von", L, y + 5);
  doc.text("Datum, Unterschrift", R - 75, y + 5);

  // Fuß
  doc.setFontSize(8);
  doc.text(`Erstellt mit Zählbrett ${version} am ${dateDE(new Date())}`, L, 287);
  doc.setTextColor(...green);
  // Rechtsbündig von Hand: mit align setzt jsPDF die Klickfläche daneben.
  const site = SITE_URL.replace("https://", "");
  doc.textWithLink(site, R - doc.getTextWidth(site), 287, { url: SITE_URL });

  return { base64: doc.output("datauristring").split(",")[1], fileName: `Kassenbericht-${stamp(d)}.pdf` };
}

export const csvFileName = () => `Zaehlbrett-Zaehlungen-${stamp(new Date()).slice(0, 10)}.csv`;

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
    if (!/^(Kassenbericht|Zaehlbrett-Zaehlungen)-.*\.(pdf|csv)$/.test(f.name)) continue;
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
