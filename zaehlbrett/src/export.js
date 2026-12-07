// Export: Tabelle (CSV) aller Zählungen, eine Zählung als Text, als PDF-Kassenbericht.
//
// In der App geht alles über das iOS-Teilen-Menü (Mail, Nachrichten, Dateien,
// AirDrop, Drucken). Im Browser wird die Datei heruntergeladen bzw. der Text
// über das Teilen des Browsers oder die Zwischenablage weitergegeben.
import { Capacitor } from "@capacitor/core";
import { Share } from "@capacitor/share";
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem";

const isNative = Capacitor.isNativePlatform();

const eur = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });
const fmt = (cents) => eur.format(cents / 100);
// Für Tabellen: ohne Tausenderpunkt und ohne €-Zeichen, damit Numbers und
// Excel (deutsch) die Zahl als Zahl erkennen und rechnen können.
const plain = (cents) => (cents / 100).toFixed(2).replace(".", ",");
export const denomName = (d) => (d.c >= 100 ? d.c / 100 + " €" : d.c + " ct");

const pad = (n) => String(n).padStart(2, "0");
const dateDE = (d) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
const timeDE = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
const longDate = (d) =>
  d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// ---- CSV ----
export function buildCsv(history, notes, coins) {
  const denoms = notes.concat(coins);
  const head = ["Datum", "Uhrzeit", ...denoms.map((d) => "Anzahl " + denomName(d)),
    "Scheine (€)", "Münzen (€)", "Gesamt (€)", "Wechselgeld (€)", "Einnahmen (€)"];
  const rows = history.map((h) => {
    const d = new Date(h.at);
    const c = h.counts || {};
    const float = h.float || 0;
    return [dateDE(d), timeDE(d), ...denoms.map((x) => String(c[x.c] || 0)),
      plain(h.notes), plain(h.coins), plain(h.total), plain(float), plain(h.total - float)];
  });
  // Semikolon und Dezimalkomma: so öffnet deutsches Excel die Datei richtig.
  // Das BOM am Anfang sorgt dafür, dass Umlaute und € nicht verstümmelt werden.
  return "﻿" + [head, ...rows].map((r) => r.join(";")).join("\r\n") + "\r\n";
}

// ---- Link ----
// Der Link öffnet die Zählung auf der Webseite. Die Zahlen stehen nur hinter
// dem „#“: Diesen Teil schickt der Browser nie an den Server, die Zählung
// landet also nirgends bei uns. Die Seite liest ihn aus und zeigt sie an.
export const SITE_URL = "https://artcyc.app/zaehlbrett";
export function viewUrl(h) {
  const c = h.counts || {};
  const parts = Object.keys(c)
    .filter((k) => c[k] > 0)
    .sort((a, b) => b - a)
    .map((k) => `${k}x${c[k]}`);
  let hash = `t=${Math.round(h.at / 1000)}&z=${parts.join(".")}`;
  if (h.float) hash += `&w=${h.float}`;
  return `${SITE_URL}/z#${hash}`;
}

// ---- Text ----
export function buildText(h, notes, coins) {
  const d = new Date(h.at);
  const c = h.counts || {};
  const lines = [`Kassenzählung ${dateDE(d)}, ${timeDE(d)} Uhr`, ""];
  const part = (title, list, sum) => {
    const used = list.filter((x) => c[x.c]);
    if (!used.length) return;
    lines.push(title);
    used.forEach((x) => lines.push(`${c[x.c]} × ${denomName(x)} = ${fmt(c[x.c] * x.c)}`));
    lines.push(`${title} gesamt: ${fmt(sum)}`, "");
  };
  part("Scheine", notes, h.notes);
  part("Münzen", coins, h.coins);
  lines.push(`Gesamtsumme: ${fmt(h.total)}`);
  if (h.float) {
    lines.push(`Abzgl. Wechselgeld: ${fmt(h.float)}`, `Einnahmen: ${fmt(h.total - h.float)}`);
  }
  lines.push("", "Online ansehen: " + viewUrl(h), "", "Gezählt mit Zählbrett – " + SITE_URL);
  return lines.join("\n");
}

// ---- PDF ----
export async function buildPdf(h, notes, coins, version) {
  // jsPDF erst bei Bedarf laden: hält den Start der App schnell.
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const d = new Date(h.at);
  const c = h.counts || {};
  const L = 20, R = 190, W = R - L;
  const green = [14, 106, 85], ink = [22, 32, 27], grey = [110, 120, 115], line = [215, 222, 218];
  // Standardschrift kennt kein „−“ (U+2212): normales Minus verwenden.
  const money = (cents) => fmt(cents).replace("−", "-");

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
      doc.text(denomName(x), L + 4, y);
      doc.text(String(n), colCount, y, { align: "right" });
      doc.text(money(n * x.c), colAmt, y, { align: "right" });
      y += 2.6; rule(y); y += 4.4;
    });
    doc.setFont("helvetica", "bold").setFontSize(11).setTextColor(...ink);
    doc.text(`Summe ${title}`, L + 4, y);
    doc.text(money(sum), colAmt, y, { align: "right" });
    y += 9;
  };
  section("Scheine", notes, h.notes);
  section("Münzen", coins, h.coins);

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

async function shareNative(opts) {
  try {
    await Share.share({ dialogTitle: opts.title, ...opts });
    return true;
  } catch (e) {
    // Schließen ohne Auswahl meldet iOS als Fehler „Share canceled“ – kein echter Fehler.
    if (/cancel/i.test(String(e && e.message))) return false;
    throw e;
  }
}
