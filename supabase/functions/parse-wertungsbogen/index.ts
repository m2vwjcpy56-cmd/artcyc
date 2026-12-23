// Edge Function: liest die Einzelübungen-Tabelle eines Wertungsbericht-PDFs per pdf.js
// (unpdf) aus dem ECHTEN Text mit Koordinaten — KEINE KI, ~instant. 1:1-Portierung des
// bewährten Web-Algorithmus (parseWertungsbogenRows). Bis zu 3 Kampfgerichte.
//
// Antwort: rows, edgePre, edgePost, footer und itemCount sind der Vertrag mit den Apps, die
// schon ausgeliefert sind — Name, Typ und Bedeutung bleiben. Besonders `footer`: iOS liest es
// als [String: [Double]], ein einziger anderer Wert darin lässt dort die GANZE Antwort
// scheitern. Alles Weitere (Kopf, Ergebnis, Seiten, Prüfung) steht in eigenen Feldern.
// Hat die Datei nur EINE Seite mit Text, sind diese fünf Felder zeichengleich mit der Fassung davor.
import { getDocumentProxy } from "https://esm.sh/unpdf@0.12.1";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const WERTUNGSBERICHT_COLS: Record<string, number> = {
  Pkte: 339.3,
  T1: 364.7, T2: 390.3, T3: 415.8,
  p1: 441.3, p2: 466.8, p3: 491.5,
  X1: 517.8, X2: 543.3, X3: 568.8,
  W1: 594.4, W2: 619.9, W3: 645.4,
  S1: 670.9, S2: 696.4, S3: 721.9,
  K1: 747.4, K2: 772.9, K3: 798.5,
};

/// Alte Apps rechnen `edgePre`/`edgePost` ungeprüft mit. Auf manchen Berichten ist das dort seit
/// jeher falsch: gelesen wird die Zeile mit den ANZAHLEN je Zeichen statt eines Randabzugs. Richtig
/// steht es in `randVor`/`randNach`. `false` gibt die richtigen Werte auch den alten Apps — das
/// ändert deren Ergebnis und ist deshalb eine Entscheidung, keine Nebensache.
const RAND_WIE_BISHER = true;

type Item = { text: string; x: number; y: number; width: number };
type Line = { y: number; items: Item[] };

/// Der EINZEL-Kampfgericht-Bogen (A4 hochkant) ist anders aufgebaut als der
/// Wertungsbericht im Querformat: die Punktespalte heißt nicht „Pkte", sondern ist als
/// „Punkt-" / „Wert" auf zwei Kopfzeilen verteilt, und die Fehlerzeichen stehen als
/// X ~ | O nebeneinander. Ohne das Wort „Pkte" fiel `detectCols` durch, der Parser nahm
/// das Querformat-Raster an und fand bei x≈339 nichts — Ergebnis: null Übungszeilen,
/// obwohl der Bogen sauber lesbar ist.
///
/// Erkannt wird an der Zeichenzeile: X ~ | O müssen ZUSAMMEN auf einer Zeile stehen
/// (im Fußteil kommt „X x 0,2 =" vor, das ist ein anderes Element und trifft nicht).
function detectSinglePanelCols(items: Item[]): { cols: Record<string, number>; y: number; pkt: number | null } | null {
  const mid = (i: Item) => i.x + (i.width || 0) / 2;
  const isCircle = (t: string) => t === "O" || t === "o" || t === "○" || t === "0";
  for (const cand of items) {
    if (cand.text !== "X") continue;
    const line = items.filter((i) => Math.abs(i.y - cand.y) <= 4);
    const wave = line.find((i) => i.text === "~");
    const bar = line.find((i) => i.text === "|");
    const circle = line.find((i) => isCircle(i.text));
    const pct = line.find((i) => i.text === "%");
    if (!wave || !bar || !circle || !pct) continue;
    // Reihenfolge muss stimmen, sonst ist es eine andere Zeile mit ähnlichen Zeichen.
    if (!(pct.x < cand.x && cand.x < wave.x && wave.x < bar.x && bar.x < circle.x)) continue;
    // Punktespalte: „Wert" (zweite Kopfzeile) oder „Punkt-" (erste) — beide über der
    // Zeichenzeile und links vom Prozentfeld.
    const above = items.filter((i) => i.y < cand.y && cand.y - i.y < 20 && i.x < pct.x);
    const wert = above.find((i) => i.text === "Wert") ?? above.find((i) => i.text === "Punkt-");
    if (!wert) continue;
    // Taktische Punkte liegen links davon („Punkte" unter „Takt-").
    const takt = above.filter((i) => i.x < wert.x - 10)
                      .sort((a, b) => b.x - a.x)
                      .find((i) => i.text === "Punkte" || i.text === "Takt-");
    const cols: Record<string, number> = {
      Pkte: mid(wert), p1: mid(pct),
      X1: mid(cand), W1: mid(wave), S1: mid(bar), K1: mid(circle),
    };
    if (takt) cols.T1 = mid(takt);
    // „Pkt." nennt je Zeile den Abzug, der aus dem Prozentwert folgt — zum Gegenrechnen.
    const pkt = line.find((i) => i.text === "Pkt.");
    return { cols, y: cand.y, pkt: pkt ? mid(pkt) : null };
  }
  return null;
}

function detectCols(items: Item[]): Record<string, number> | null {
  const pkte = items.find((i) => i.text === "Pkte");
  if (!pkte) return null;
  const headerY = pkte.y;
  const re = /^(Pkte|T[123]|%[123]|X[123]|W[123]|S[123]|K[123])$/;
  const cols: Record<string, number> = {};
  for (const it of items) {
    if (Math.abs(it.y - headerY) > 5) continue;
    const m = it.text.match(re);
    if (!m) continue;
    let name = m[1];
    if (name[0] === "%") name = "p" + name.slice(1);
    cols[name] = it.x + (it.width || 0) / 2;
  }
  if (!["Pkte", "X1", "K3"].every((n) => n in cols)) return null;
  return cols;
}

function classify(xMid: number, cols: Record<string, number>, maxDist: number): string | null {
  let best: string | null = null, bestD = 999;
  for (const [name, cx] of Object.entries(cols)) {
    const d = Math.abs(xMid - cx);
    if (d < bestD) { best = name; bestD = d; }
  }
  return bestD < maxDist ? best : null;
}

/// Die beiden Zeilen OHNE Punktwert direkt vor der ersten und nach der letzten Übung:
/// dort stehen die Abzüge fürs An- und Abfahren. Sie haben keinen gedruckten Punktwert
/// und fielen deshalb bisher durch die Anker-Prüfung — die Zeichen gingen verloren.
///
/// Angenommen werden nur EINSTELLIGE Zahlen (1–9) in den Spalten X/W/S/K. Auf dem Bogen
/// steht je Zelle höchstens eine Ziffer; mehrstellige Treffer in diesem Bereich stammen
/// aus Fuß- oder Kopfzeilen und werden bewusst verworfen, statt sie als Abzug zu deuten.
function edgeRowFrom(line: { y: number; items: Item[] } | undefined,
                     cols: Record<string, number>): any | null {
  if (!line) return null;
  const out: any = { kg1: {}, kg2: {}, kg3: {} };
  let found = false;
  for (const it of line.items) {
    // Links der Wertespalten steht Text → dann ist es keine Randzeile. Die Grenze
    // kommt aus den erkannten Spalten, damit sie auch beim Hochkant-Bogen sitzt.
    if (it.x < Math.min(...Object.values(cols)) - 15) return null;
    const col = classify(it.x + (it.width || 0) / 2, cols, 15);
    if (!col) continue;
    const prefix = col.slice(0, -1);
    if (!["X", "W", "S", "K"].includes(prefix)) continue;
    if (!/^[1-9]$/.test(it.text)) continue;
    const target = out["kg" + col[col.length - 1]];
    if (target) { target[prefix] = parseInt(it.text, 10); found = true; }
  }
  return found ? out : null;
}

/// Die Fuß-Summen je Kampfgericht — ueber die POSITION, nicht ueber die Reihenfolge.
///
/// Die App las sie bisher aus reinem PDF-Text und nahm sie in der Reihenfolge, in der
/// PDFKit sie liefert. Diese Reihenfolge ist aber nicht garantiert: auf einem Bogen kam
/// „Abzug Ausfuehrung: 7,80" vor „9,50", und damit wurde die Rechnung von KG1 gegen den
/// Sollwert von KG2 geprueft — die Pruefsumme meldete eine Abweichung von genau der
/// Differenz der beiden (1,70), einmal zu viel und einmal zu wenig.
///
/// Hier stehen Koordinaten zur Verfuegung: die Vorkommen eines Etiketts werden nach x
/// sortiert, das linkeste gehoert zu KG1. Damit ist die Zuordnung eindeutig.
function parseFooter(items: Item[]): Record<string, number[]> {
  const labels: Record<string, RegExp> = {
    ausfuehrung: /^Abzug\s+Ausf(ü|ue)hrung:?$/i,
    schwierigkeit: /^Abzug\s+Schwierigkeit:?$/i,
    gesamtabzug: /^Gesamtabzug:?$/i,
    ausgefahren: /^Ausgefahrene\s+Punkte:?$/i,
  };
  const out: Record<string, number[]> = {};
  for (const [key, re] of Object.entries(labels)) {
    const hits = items.filter((i) => re.test(i.text)).sort((a, b) => a.x - b.x);
    const values: number[] = [];
    for (const h of hits) {
      // Der Wert steht RECHTS vom Etikett auf derselben Zeile — der naechste
      // Zahlentreffer, nicht irgendeiner weiter hinten aus dem naechsten Block.
      const same = items
        .filter((i) => Math.abs(i.y - h.y) <= 4 && i.x > h.x && /^\d+[.,]\d+$/.test(i.text))
        .sort((a, b) => a.x - b.x);
      if (same.length) values.push(parseFloat(same[0].text.replace(",", ".")));
    }
    if (values.length) out[key] = values;
  }
  // Manche Boegen schreiben Etikett und Wert in EIN Textelement ("Abzug Ausführung: 7,80").
  for (const [key, re] of Object.entries(labels)) {
    if (out[key]) continue;
    const src = re.source.replace(/:\?\$$/, "");
    const combined = items
      .filter((i) => new RegExp(src + "\\s*:?\\s*\\d", "i").test(i.text))
      .sort((a, b) => a.x - b.x);
    const values = combined
      .map((i) => i.text.match(/(\d+[.,]\d+)\s*$/)?.[1])
      .filter((v): v is string => !!v)
      .map((v) => parseFloat(v.replace(",", ".")));
    if (values.length) out[key] = values;
  }
  return out;
}

/// Eine Übungszeile samt allem, was nur zum Prüfen gebraucht wird. `row` ist der alte Vertrag.
type Zeile = {
  row: any; nr: number | null; nummer: string | null; name: string;
  pkt: number | null; gruende: string[]; seite: number;
};
type Raster = { cols: Record<string, number>; hochkant: boolean; pkt: number | null };
type Tabelle = { raster: Raster; kopfY: number | null; lines: Line[]; anker: number[]; zeilen: Zeile[] };

function parseRows(items: Item[], seite = 1, erbe: Raster | null = null): Tabelle {
  const wide = detectCols(items);
  const single = wide ? null : detectSinglePanelCols(items);
  // Eine Fortsetzungsseite wiederholt die Kopfzeile nicht immer — dann gilt das Raster der
  // Seite davor weiter.
  const geerbt = !wide && !single ? erbe : null;
  const cols = wide || single?.cols || geerbt?.cols || WERTUNGSBERICHT_COLS;
  const raster: Raster = { cols, hochkant: single !== null || !!geerbt?.hochkant, pkt: single?.pkt ?? geerbt?.pkt ?? null };
  // Beim Hochkant-Bogen steht im Fußteil „+ Taktische Punkte: 0,50" und
  // „- Gesamtabzug: 9,13" ZUFÄLLIG in der Punktespalte — beides sah wie eine
  // Übungszeile aus und verfälschte die Summe um genau diese 9,63. Übungszeilen
  // tragen dort immer eine Übungsnummer, Fußzeilen nie; also wird sie verlangt.
  // Nur für dieses Format — beim Querformat bleibt es bei der alten Regel, damit
  // dort kein Bogen ohne Nummern plötzlich leer bleibt.
  const requireCode = raster.hochkant;
  const anchorX = cols.Pkte;
  const anchorTol = cols === WERTUNGSBERICHT_COLS ? 12 : 8;
  // Wo der Übungsname endet, ergibt sich aus der linkesten Wertespalte — beim
  // Hochkant-Bogen liegt die woanders als im Querformat, und eine festverdrahtete
  // Grenze von 330 hätte dort mitten in die Zahlenspalten gezeigt.
  const nameMax = Math.min(...Object.values(cols)) - 15;
  const sorted = items.slice().sort((a, b) => a.y - b.y);
  const lines: Line[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(it.y - last.y) <= 5) last.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  const zeilen: Zeile[] = [];
  const anker: number[] = [];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const anchor = line.items.find((it) => {
      const xMid = it.x + (it.width || 0) / 2;
      if (Math.abs(xMid - anchorX) >= anchorTol) return false;
      if (!/^\d+,\d+$/.test(it.text)) return false;
      const val = parseFloat(it.text.replace(",", "."));
      return val >= 0.5 && val <= 20;
    });
    if (!anchor) continue;
    const row: any = { points: parseFloat(anchor.text.replace(",", ".")), kg1: {}, kg2: {}, kg3: {}, code: null, name: "" };
    const z: Zeile = { row, nr: null, nummer: null, name: "", pkt: null, gruende: [], seite };
    const nameTokens: Item[] = [];
    for (const it of line.items) {
      if (it === anchor) continue;
      if (it.x < 60) {
        const m = it.text.match(/^\d{0,2}(\d{4}[a-z]?)$/);
        if (m) row.code = m[1];
        // Dasselbe noch einmal für die neuen Felder: laufende Nummer, Übungsnummer und — wenn
        // der Bogen alles in EIN Textstück schreibt („1 1103a Sattelstand HR.") — der Name.
        const l = it.text.match(/^(?:(\d{1,3})\s+|(\d{2}))?(\d{4}[a-z]?)(?:\s+(\D.*))?$/i);
        if (l) {
          z.nummer = l[3].toLowerCase();
          if (l[1] ?? l[2]) z.nr = parseInt(l[1] ?? l[2], 10);
          if (l[4]) z.name = l[4];
        } else if (/^\d{1,3}$/.test(it.text)) z.nr = parseInt(it.text, 10);
        continue;
      }
      if (it.x < nameMax) { nameTokens.push(it); continue; }
      const xMid = it.x + (it.width || 0) / 2;
      const col = classify(xMid, cols, 15);
      const num = parseFloat(it.text.replace(",", "."));
      if (!col || col === "Pkte") {
        if (raster.pkt !== null && Math.abs(xMid - raster.pkt) < 11 && !isNaN(num)) z.pkt = num;
        else z.gruende.push("zelle-unklar");
        continue;
      }
      if (isNaN(num)) { z.gruende.push("zelle-unklar"); continue; }
      const kg = col[col.length - 1];
      const prefix = col.slice(0, -1);
      const target = row["kg" + kg];
      if (target) {
        // Zwei Werte in einer Zelle: der letzte gewinnt wie bisher, aber es fällt auf.
        if (target[prefix] !== undefined) z.gruende.push("zelle-doppelt");
        target[prefix] = num;
      }
    }
    if (requireCode && !row.code) continue;
    // Die Takt-Spalte bedeutet in den beiden Bogenformaten VERSCHIEDENES: im
    // Querformat steht dort der ANERKANNTE Wert (z. B. 8,6), im Hochkant-Bogen nur
    // der ZUSCHLAG (0,50) — die Fußzeile addiert dort ebenfalls nur die Zuschläge.
    // Die App erwartet durchgehend den anerkannten Wert; ohne Umrechnung zählte die
    // Übung mit 0,50 statt 8,6 und das Ergebnis lag um den Punktwert der Übung daneben.
    // Sicherheitsnetz: ein Zuschlag ist immer kleiner als der Punktwert selbst.
    if (raster.hochkant) {
      for (const kg of [row.kg1, row.kg2, row.kg3]) {
        if (kg && typeof kg.T === "number" && row.points && kg.T < row.points) {
          kg.T = Math.round((row.points + kg.T) * 100) / 100;
        }
      }
    }
    nameTokens.sort((a, b) => a.x - b.x);
    row.name = nameTokens.map((t) => t.text).join(" ").replace(/\s+/g, " ").trim();
    // Neuere Berichte drucken den Namen der Zeile darüber ein zweites Mal knapp ÜBER die
    // eigene Zeile. `name` enthält deshalb beide; `uebungsname` lässt den fremden weg.
    const davor = zeilen[zeilen.length - 1]?.name;
    const eigene = nameTokens.filter((t) => !(davor && glatt(t.text) === davor && t.y < anchor.y - 0.5));
    // Steht ein Stück nicht auf der Höhe der Werte, ist der Name umbrochen: es kann auch der Rest
    // der Zeile darüber sein.
    if (eigene.some((t) => Math.abs(t.y - anchor.y) > 1)) z.gruende.push("name-unklar");
    if (!z.name) z.name = eigene.map((t) => t.text).join(" ");
    z.name = glatt(z.name);
    if (!z.name) z.gruende.push("name-unklar");
    zeilen.push(z);
    anker.push(li);
  }
  // Text in der Namensspalte zwischen den Zeilen gehört zu einem umbrochenen Namen. Zu welchem,
  // ist nicht sicher — also fällt es bei der näheren auf, bei gleichem Abstand bei beiden.
  const hoehe = anker.map((a) => lines[a].y), abstand = Math.min(...hoehe.slice(1).map((y, i) => y - hoehe[i]), 20);
  for (let li = 0; li < lines.length; li++) {
    if (anker.includes(li)) continue;
    for (const t of lines[li].items) {
      if (t.x < 60 || t.x >= nameMax || !/\p{L}/u.test(t.text) || FUSS.test(t.text) || /^(Vor|Nach) Übung \d+$/i.test(t.text)) continue;
      const weg = hoehe.map((y) => Math.abs(y - t.y)), min = Math.min(...weg);
      if (min > abstand * 0.75) continue;
      zeilen.forEach((z, i) => { if (weg[i] < min + 1.5 && z.name !== glatt(t.text) && zeilen[i - 1]?.name !== glatt(t.text)) z.gruende.push("name-unklar"); });
    }
  }
  return { raster, kopfY: wide ? items.find((i) => i.text === "Pkte")!.y : single?.y ?? null, lines, anker, zeilen };
}

const FUSS = /Abzug|Gesamt|Aufgestellte|Ansager|Schreiber|Chief|geprüft|Punkte:/i;
const glatt = (s: string) => s.normalize("NFC").replace(/\s+/g, " ").trim();
const r2 = (x: number) => Math.round(x * 100 + 1e-6) / 100;
const zahl = (s: string): number | null => /^\d+[.,]\d+$/.test(s) ? parseFloat(s.replace(",", ".")) : null;

/// Der Wert zu einem Etikett: im selben Textstück oder das NÄCHSTE Stück rechts davon. Steht
/// dort wieder Text, ist das Feld leer — sonst bekäme „+ Ergebnis Jury 2" die Zahl aus dem
/// Abzugsblock daneben.
function wertNeben(items: Item[], etikett: RegExp): number | null {
  for (const h of items) {
    const m = h.text.match(etikett);
    if (!m) continue;
    const dahinter = h.text.slice(m[0].length).trim();
    if (dahinter) { const v = zahl(dahinter); if (v !== null) return v; continue; }
    const rechts = items.filter((i) => Math.abs(i.y - h.y) <= 4 && i.x > h.x && /[\p{L}\d]/u.test(i.text)).sort((a, b) => a.x - b.x)[0];
    const v = rechts ? zahl(rechts.text) : null;
    if (v !== null) return v;
  }
  return null;
}

// MARK: Kopf

const KOPF_FELDER = ["wettbewerb", "datumISO", "datumBisISO", "ort", "ausrichter", "startnummer", "starter", "verein", "disziplin", "druckdatumISO"] as const;
type Kopf = Record<typeof KOPF_FELDER[number], string | null>;
const leererKopf = () => Object.fromEntries(KOPF_FELDER.map((f) => [f, null])) as Kopf;

function isoDatum(s: string): string | null {
  const de = s.match(/^(\d{1,2})\.\s?(\d{1,2})\.\s?(\d{4}|\d{2})$/), iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const [j, m, t] = de ? [de[3].length === 2 ? "20" + de[3] : de[3], de[2], de[1]] : iso ? iso.slice(1) : [];
  if (!j || +m < 1 || +m > 12 || +t < 1 || +t > 31) return null;
  return `${j}-${m.padStart(2, "0")}-${t.padStart(2, "0")}`;
}

/// Wettkämpfe über zwei Tage: „14./15.11.2026", „31.10.-01.11.2026", „14.11.2026 - 15.11.2026".
const EIN_TAG = /\d{1,2}\.\s?\d{1,2}\.\s?(?:\d{4}|\d{2})(?!\d)/, BIS = /\s*(?:\/|-|–|\+|&|bis|und)\s*/;
const ZWEI_TAGE = new RegExp(`^(\\d{1,2})\\.(?:\\s?(\\d{1,2})\\.)?(?:\\s?(\\d{4}|\\d{2}))?${BIS.source}(${EIN_TAG.source})`, "i");
function zweiTage(s: string): { von: string; bis: string; laenge: number } | null {
  const m = s.match(ZWEI_TAGE), bis = m && isoDatum(m[4]);
  if (!m || !bis) return null;
  const jahr = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : bis.slice(0, 4), monat = m[2] ?? bis.slice(5, 7);
  let von = isoDatum(`${m[1]}.${monat}.${jahr}`);
  // „31.12./01.01.2027" fängt im Jahr davor an.
  if (von && von > bis && !m[3]) von = isoDatum(`${m[1]}.${monat}.${+jahr - 1}`);
  return von && von < bis ? { von, bis, laenge: m[0].length } : null;
}

/// Stammdaten oberhalb der Tabelle. Feldnamen wie `ParsedReport` in der iOS-App.
function leseKopf(items: Item[], bis: number, hochkant: boolean): Kopf {
  const kopf = leererKopf();
  const oben = items.filter((i) => i.y < bis - 1);
  const feld: Record<string, keyof Kopf> = {
    "wettbewerb": "wettbewerb", "datum": "datumISO", "ort": "ort", "ausrichter": "ausrichter", "veranstalter": "ausrichter",
    "startnummer": "startnummer", "starter": "starter", "verein": "verein", "disziplin": "disziplin",
  };
  const setze = (f: keyof Kopf, roh: string) => {
    const v = glatt(roh.replace(/\s{2,}.*$/, ""));
    // „—" ist der Platzhalter der Bögen für ein leeres Feld, kein Wert.
    if (kopf[f] || !/[\p{L}\d]/u.test(v)) return;
    const z = f === "datumISO" ? zweiTage(v) : null;
    if (z) kopf.datumBisISO = z.bis;
    kopf[f] = f === "datumISO" ? z?.von ?? isoDatum(v) : v;
  };
  // Auf dem Hochkant-Bogen steht die Startnummer in einer eigenen Spalte UNTER ihrem Etikett.
  const nrEtikett = hochkant ? oben.find((i) => /^Startnummer$/i.test(i.text)) : undefined;
  const etikett = /^(Wettbewerb|Datum\s*\/\s*Ort|Datum|Ort|Ausrichter|Veranstalter|Startnummer|Starter|Verein|Disziplin)\s*:\s*(.*)$/i;
  for (const h of oben) {
    const m = h.text.match(etikett);
    if (!m) continue;
    const zeile = oben.filter((i) => i !== h && Math.abs(i.y - h.y) <= 4 && i.x > h.x && (!nrEtikett || i.x < nrEtikett.x - 3)).sort((a, b) => a.x - b.x);
    const ende = zeile.findIndex((i) => /^\p{L}[^\d:]*:/u.test(i.text));
    const wert = [m[2], ...zeile.slice(0, ende < 0 ? undefined : ende).map((i) => i.text)].filter(Boolean).join(" ");
    if (/\//.test(m[1])) {
      const d = wert.slice(0, zweiTage(wert)?.laenge ?? 0) || wert.match(new RegExp(`^${EIN_TAG.source}|^\\d{4}-\\d{2}-\\d{2}`))?.[0];
      if (d) setze("datumISO", d);
      setze("ort", wert.slice(d?.length ?? 0).replace(/^[\s,]+/, ""));
    } else setze(feld[m[1].toLowerCase()], wert);
  }
  if (hochkant) {
    // Der Name steht ohne Doppelpunkt unter „Wettbewerber", links vom Block mit den Etiketten.
    const wer = oben.find((i) => /^Wettbewerber$/i.test(i.text)) ?? oben.find((i) => /^UCI-ID$/i.test(i.text));
    const block = Math.min(...oben.filter((i) => etikett.test(i.text)).map((i) => i.x), Infinity);
    const darunter = (e: Item) => oben.filter((i) => i.y - e.y > 8 && i.y - e.y < 24);
    if (wer) {
      // Der Vordruck hat dort sechs Zeilen: beim Zweier und Vierer steht je Zeile ein Name.
      const namen: Line[] = [];
      for (const i of oben.filter((i) => i.y - wer.y > 8 && i.y < bis - 16 && i.x < block - 5 && /\p{L}/u.test(i.text) && !/:/.test(i.text)).sort((a, b) => a.y - b.y)) {
        const z = namen[namen.length - 1];
        if (z && i.y - z.y <= 4) z.items.push(i); else namen.push({ y: i.y, items: [i] });
      }
      setze("starter", namen.map((z) => z.items.sort((a, b) => a.x - b.x).map((i) => i.text).join(" ")).join(" / "));
    }
    if (nrEtikett) {
      const mitte = nrEtikett.x + nrEtikett.width / 2;
      const n = darunter(nrEtikett).find((i) => Math.abs(i.x + i.width / 2 - mitte) < 30 && /^[\p{L}\d-]{1,8}$/u.test(i.text));
      if (n) setze("startnummer", n.text);
    }
    // Ganz unten rechts steht das DRUCKdatum. Es ist kein Wettkampfdatum und heißt darum auch
    // nicht so — aber zwei Bögen ohne jede Kopfangabe lassen sich nur daran unterscheiden.
    const unten = items.filter((i) => i.y > bis && i.x > 300 && isoDatum(i.text)).sort((a, b) => b.y - a.y)[0];
    if (unten) kopf.druckdatumISO = isoDatum(unten.text);
  }
  return kopf;
}

// MARK: Seiten zu Bögen ordnen
//
// Geraten wird nicht. Zusammen kommt nur, was etwas auf dem Papier zusammenhält: die laufende
// Nummer, die weitergeht; derselbe Name mit Startnummer oder Wettbewerb und Datum; das Ergebnis
// der anderen Kampfgerichte, das auf dem Blatt steht; oder die gedruckten Summen, die nur in EINER
// Zusammenstellung aufgehen. Kommt mehr als eine in Frage, bleiben die Seiten getrennt, und
// `zuordnung-unklar` steht an allen, die es betrifft.

type Seite = {
  seite: number; platz: number; items: Item[]; tab: Tabelle; kopf: Kopf; art: string; bogen: number | null;
  /// Nur auf dem Hochkant-Bogen: die gedruckte Nummer des Kampfgerichts.
  kampfgericht: number | null;
  /// Welche Summen auf der Seite stehen — daran hängt, ob ein Bogen fertig ist.
  summen: string[];
};
/// Ein Teil ist eine zusammenhängende Tabelle: im Querformat der ganze Bogen, hochkant der
/// Bogen EINES Kampfgerichts. Mehrere Seiten hat er nur, wenn die Tabelle weiterläuft.
type Teil = { hochkant: boolean; kampfgericht: number | null; kopf: Kopf; seiten: Seite[]; zeilen: Zeile[]; hinweise: Set<string> };
type Bogen = { hochkant: boolean; kopf: Kopf; teile: Teil[]; hinweise: Set<string> };

const gleich = (a: string | null, b: string | null) => a !== null && b !== null && a.toLowerCase() === b.toLowerCase();
/// Das Druckdatum zählt hier nicht: zwei Kampfgerichte können an verschiedenen Tagen drucken.
const widerspruch = (a: Kopf, b: Kopf) => KOPF_FELDER.some((f) => f !== "druckdatumISO" && a[f] !== null && b[f] !== null && !gleich(a[f], b[f]));
/// Derselbe Start: Name und dazu Startnummer oder Wettbewerb mit Datum — und nichts dagegen.
const derselbeStart = (a: Kopf, b: Kopf) => !widerspruch(a, b) && gleich(a.starter, b.starter)
  && (gleich(a.startnummer, b.startnummer) || (gleich(a.wettbewerb, b.wettbewerb) && gleich(a.datumISO, b.datumISO)));
const abdruck = (items: Item[]) => items.map((i) => `${i.text}@${Math.round(i.x)},${Math.round(i.y)}`).sort().join("|");
const mitNummern = (z: Zeile[]) => z.filter((r) => r.nummer).length * 2 > z.length;

/// Die laufende Nummer der ersten und der letzten Zeile, auch wenn gerade diese nicht lesbar ist.
function vonBis(z: Zeile[]): [number, number] | null {
  const i = z.findIndex((r) => r.nr !== null);
  if (i < 0) return null;
  const j = z.length - 1 - z.slice().reverse().findIndex((r) => r.nr !== null);
  return [z[i].nr! - i, z[j].nr! + z.length - 1 - j];
}

const SUMMEN: Record<string, RegExp> = {
  aufgestellt: /^(Aufgestellte\s+Punkte|Schwierigkeits-?\s*Punkte)\s*:?/i, endergebnis: /^(Endergebnis\s*:?|:\s*[1-4]\s*=)/i, ergebnis: /^Ergebnis\s*:/i,
};
const summenAuf = (items: Item[]) => [...Object.keys(parseFooter(items)), ...Object.keys(SUMMEN).filter((k) => wertNeben(items, SUMMEN[k]) !== null)];

/// Gehen die gedruckten Summen auf, wenn die Seite zu diesem Teil kommt? `null`: nichts gedruckt.
function probe(t: Teil, s: Seite): boolean | null {
  const p = antworte({ hochkant: t.hochkant, kopf: t.kopf, hinweise: new Set(),
    teile: [{ ...t, seiten: [...t.seiten, s], zeilen: [...t.zeilen, ...s.tab.zeilen] }] }).neu.pruefung;
  return p.length ? p.every((x) => x.stimmt) : null;
}

/// Verteilt Seiten auf offene Tabellen, jede höchstens einmal. Was übrig bleibt und mehr als einen
/// Platz hätte, kommt als `unklar` zurück.
function verteile(ps: Seite[], ts: Teil[], passt: (s: Seite, t: Teil) => boolean): { fest: Map<Seite, Teil>; unklar: Map<Seite, Teil[]> } {
  const wahl = new Map(ps.map((s) => [s, ts.filter((t) => passt(s, t))] as [Seite, Teil[]]));
  const fest = new Map<Seite, Teil>();
  const nimm = (s: Seite, t: Teil) => {
    fest.set(s, t); wahl.delete(s);
    for (const [x, l] of wahl) if (l.includes(t)) wahl.set(x, l.filter((y) => y !== t));
  };
  // Eindeutig heißt in BEIDE Richtungen: die Seite hat nur diesen Platz, und niemand sonst will ihn.
  const eindeutig = (gut: (s: Seite, t: Teil) => boolean) => {
    for (let weiter = true; weiter;) {
      weiter = false;
      for (const [s, l] of [...wahl]) {
        const k = l.filter((t) => gut(s, t));
        if (k.length === 1 && ![...wahl].some(([x, m]) => x !== s && m.includes(k[0]) && gut(x, k[0]))) { nimm(s, k[0]); weiter = true; }
      }
    }
  };
  eindeutig((s, t) => derselbeStart(t.kopf, s.kopf));
  eindeutig(() => true);
  const gemerkt = new Map<Teil, Map<Seite, boolean | null>>();
  const geht = (s: Seite, t: Teil) => {
    const m = gemerkt.get(t) ?? new Map(); gemerkt.set(t, m);
    if (!m.has(s)) m.set(s, probe(t, s));
    return m.get(s)!;
  };
  // Folgt JEDE Seite unmittelbar auf ihre Tabelle, ist die Reihenfolge der Beleg — solange keine
  // Summe widerspricht. Liegt auch nur eine woanders, sagt die Reihenfolge nichts mehr.
  const offen = () => [...wahl].filter(([, l]) => l.length);
  const davor = (s: Seite, l: Teil[]) => l.find((t) => t.seiten[t.seiten.length - 1].platz + 1 === s.platz);
  if (offen().every(([s, l]) => { const t = davor(s, l); return t && geht(s, t) !== false; })) {
    for (const [s, l] of offen()) nimm(s, davor(s, l)!);
  } else if (offen().length * ts.length <= 400) {
    eindeutig((s, t) => geht(s, t) === true);
    eindeutig(() => true);
  }
  return { fest, unklar: new Map(offen()) };
}

/// Zwei Blätter verschiedener Kampfgerichte: gehören sie zum selben Lauf?
///   beweis  das eine nennt das Ergebnis des anderen, oder beide dasselbe Endergebnis
///   start   gedruckte Nummern, dieselben Übungen, derselbe Name im selben Wettbewerb
///   offen   nichts spricht dagegen, aber auch nichts wirklich dafür
function verhaeltnis(a: Teil, b: Teil, x: Gedruckt, y: Gedruckt): "beweis" | "start" | "offen" | "nein" {
  if (widerspruch(a.kopf, b.kopf) || x.gesamt || y.gesamt) return "nein";
  // Ein Bruchstück ohne seinen Anfang lässt sich nicht vergleichen.
  if ([a, b].some((t) => (vonBis(t.zeilen)?.[0] ?? 1) > 1)) return "offen";
  const nummeriert = a.kampfgericht !== null && b.kampfgericht !== null;
  if (nummeriert && a.kampfgericht === b.kampfgericht) return "nein";
  const ex = x.ergebnis[0] ?? null, ey = y.ergebnis[0] ?? null;
  const paare = [[x.punkte, y.punkte], [x.ende, y.ende], [x.durch, y.durch], [x.andere[b.kampfgericht ?? 0] ?? null, ey], [y.andere[a.kampfgericht ?? 0] ?? null, ex],
    [x.durch === 2 && ex !== null && ey !== null ? r2((ex + ey) / 2) : null, x.ende]];
  if (paare.some(([p, q]) => p !== null && q !== null && !nahe(p, q))) return "nein";
  const nummern = new Set(a.zeilen.map((z) => z.nummer));
  const gemeinsam = b.zeilen.filter((z) => z.nummer && nummern.has(z.nummer)).length / Math.min(a.zeilen.length, b.zeilen.length);
  if (gemeinsam < 0.8) return gemeinsam < 0.5 ? "nein" : "offen";
  if (((x.durch ?? 0) > 1 && x.ende !== null && y.ende !== null) || paare.slice(3, 5).some(([p, q]) => p !== null && q !== null)) return "beweis";
  // Ohne Wettkampfdatum ist das Druckdatum das einzige — dann zählt es doch.
  if (!(a.kopf.datumISO && b.kopf.datumISO) && a.kopf.druckdatumISO && b.kopf.druckdatumISO && a.kopf.druckdatumISO !== b.kopf.druckdatumISO) return nummeriert ? "offen" : "nein";
  return nummeriert && derselbeStart(a.kopf, b.kopf) ? "start" : "offen";
}

/// Hochkant hat jedes Kampfgericht sein eigenes Blatt. Hier finden die Blätter eines Laufs zusammen.
function gruppiere(teile: Teil[]): Teil[][] {
  const summen = teile.map((t) => leseSummen(t, true));
  const paar = teile.map((a, i) => teile.map((b, j) => j < i ? verhaeltnis(b, a, summen[j], summen[i]) : "nein"));
  const v = (i: number, j: number) => i > j ? paar[i][j] : paar[j][i];
  let gruppen: number[][] = [];
  const unklar = (l: number[]) => l.forEach((i) => teile[i].hinweise.add("zuordnung-unklar"));
  teile.forEach((_, i) => {
    const g = gruppen.filter((g) => g.some((j) => v(i, j) === "beweis") && !g.some((j) => v(i, j) === "nein"));
    if (g.length === 1) g[0].push(i); else { gruppen.push([i]); if (g.length) unklar([i, ...g.flat()]); }
  });
  const voll = (g: number[]) => { const d = summen[g[0]].durch; return d !== null && d > 1 && g.length >= d; };
  const zu = (g: number[], h: number[]) => {
    if (voll(g) || voll(h)) return "nein";
    const alle = g.flatMap((i) => h.map((j) => v(i, j)));
    return alle.includes("nein") ? "nein" : alle.includes("offen") ? "offen" : "start";
  };
  // Zwei Läufe derselben Sportlerin tragen denselben Kopf: Blatt 2 passt dann zu beiden Blättern 1.
  const uebrig = new Set(gruppen), neu: number[][] = [];
  for (const g of gruppen) {
    if (!uebrig.delete(g)) continue;
    const netz = [g];
    for (let k = 0; k < netz.length; k++) for (const h of [...uebrig]) if (zu(netz[k], h) === "start") { netz.push(h); uebrig.delete(h); }
    if (netz.every((a, i) => netz.every((b, j) => i === j || zu(a, b) === "start"))) { neu.push(netz.flat()); continue; }
    // Liegen sie geordnet hintereinander (1, 2, 1, 2), ist das die beste Lesart, aber kein Beleg.
    unklar(netz.flat());
    const folge = netz.flat().sort((a, b) => teile[a].seiten[0].platz - teile[b].seiten[0].platz), stapel: number[][] = [];
    for (const i of folge) {
      const s = stapel[stapel.length - 1], z = s?.[s.length - 1];
      const direkt = s && teile[z].seiten[teile[z].seiten.length - 1].platz + 1 === teile[i].seiten[0].platz;
      if (direkt && teile[z].kampfgericht! < teile[i].kampfgericht! && s.every((j) => v(i, j) === "start")) s.push(i); else stapel.push([i]);
    }
    const reihe = (s: number[]) => s.map((i) => teile[i].kampfgericht).join();
    if (netz.every((g) => g.length === 1) && stapel[0].length > 1 && stapel.every((s) => reihe(s) === reihe(stapel[0]))) neu.push(...stapel);
    else neu.push(...netz);
  }
  gruppen = neu;
  gruppen.forEach((g, i) => gruppen.slice(0, i).forEach((h) => { if (zu(g, h) !== "nein") unklar([...g, ...h]); }));
  return gruppen.map((g) => g.map((i) => teile[i]));
}

function ordne(alle: { seite: number; items: Item[] }[]): { seiten: Seite[]; boegen: Bogen[]; hinweise: Set<string> } {
  const seiten: Seite[] = [], teile: Teil[] = [], hinweise = new Set<string>();
  // Hat irgendeine Seite eine erkennbare Kopfzeile, darf das feste Raster nicht auch noch aus
  // einem Deckblatt oder einer Ergebnisliste Übungen herauslesen.
  const mitKopf = alle.some((s) => detectCols(s.items) || detectSinglePanelCols(s.items));
  let erbe: Raster | null = null, platz = 0;
  const gesehen = new Map<string, Seite>(), doppelt = new Map<Seite, Seite>();
  for (const { seite, items } of alle) {
    const tab = parseRows(items, seite, erbe);
    const ersteY = tab.anker.length ? tab.lines[tab.anker[0]].y : Infinity;
    const kopf = leseKopf(items, tab.kopfY ?? ersteY, tab.raster.hochkant);
    const jury = tab.raster.hochkant && tab.kopfY !== null
      ? items.filter((i) => i.y < tab.kopfY!).map((i) => i.text.match(/(?:^|[^\p{L}])(?:Jury|Kampfgericht|KG)\s*([1-9])$/iu)?.[1]).find(Boolean) : undefined;
    const s: Seite = { seite, platz: items.length ? platz++ : -1, items, tab, kopf, art: items.length ? "ohne-tabelle" : "leer", bogen: null,
      kampfgericht: jury ? parseInt(jury, 10) : null, summen: summenAuf(items) };
    // Ohne eigene Kopfzeile zählt nur, was Übungsnummern trägt — oder was eine Tabelle ohne
    // Nummern auf der Seite davor fortsetzt.
    if (tab.kopfY === null && mitKopf && tab.zeilen.length && !mitNummern(tab.zeilen)) {
      const v = seiten.find((x) => x.platz === s.platz - 1);
      if (!(erbe && v?.tab.zeilen.length && !mitNummern(v.tab.zeilen) && !v.summen.includes("ausfuehrung"))) tab.zeilen = [];
    }
    if (tab.kopfY !== null && tab.zeilen.length) erbe = tab.raster;
    seiten.push(s);
    if (!tab.zeilen.length) continue;
    const a = abdruck(items), schon = gesehen.get(a);
    if (schon) { doppelt.set(s, schon); s.art = "doppelt"; } else gesehen.set(a, s);
  }
  const tabellen = seiten.filter((s) => s.tab.zeilen.length && !doppelt.has(s));

  // ---- 1. Welche Seite setzt welche Tabelle fort?
  const beginne = (s: Seite) => teile.push({ hochkant: s.tab.raster.hochkant, kampfgericht: s.kampfgericht, kopf: { ...s.kopf }, seiten: [s], zeilen: s.tab.zeilen, hinweise: new Set() });
  const haenge = (t: Teil, s: Seite, art: string) => {
    if (!derselbeStart(t.kopf, s.kopf) && probe(t, s) === false) t.hinweise.add("zuordnung-unklar");
    s.art = art; t.seiten.push(s); t.zeilen = [...t.zeilen, ...s.tab.zeilen]; t.kampfgericht ??= s.kampfgericht;
    for (const f of KOPF_FELDER) t.kopf[f] ??= s.kopf[f];
  };
  const vertraegt = (s: Seite, t: Teil) => t.hochkant === s.tab.raster.hochkant && !widerspruch(t.kopf, s.kopf)
    && (s.kampfgericht === null || t.kampfgericht === null || s.kampfgericht === t.kampfgericht);
  const setzeFort = (ps: Seite[], passt: (s: Seite, t: Teil) => boolean, hinweis?: string) => {
    const { fest, unklar } = verteile(ps, teile.slice(), passt);
    for (const s of ps) {
      const t = fest.get(s);
      if (t) { haenge(t, s, "fortsetzung"); if (hinweis) t.hinweise.add(hinweis); continue; }
      beginne(s);
      if (unklar.has(s)) [teile[teile.length - 1], ...unklar.get(s)!].forEach((x) => x.hinweise.add("zuordnung-unklar"));
    }
  };
  // Mit laufender Nummer: sie geht weiter, egal in welcher Reihenfolge die Seiten liegen.
  const anfang = new Map(tabellen.map((s) => [s, vonBis(s.tab.zeilen)?.[0] ?? null] as [Seite, number | null]));
  for (const n of [...new Set([...anfang.values()].filter((x): x is number => x !== null))].sort((a, b) => a - b)) {
    setzeFort(tabellen.filter((s) => anfang.get(s) === n), (s, t) => n > 1 && vonBis(t.zeilen)?.[1] === n - 1 && vertraegt(s, t));
  }
  // Ohne: nur nach vorn, nur solange die Summen noch fehlen, und nur, wenn es andere Übungen sind.
  for (const s of tabellen.filter((s) => anfang.get(s) === null)) {
    setzeFort([s], (s, t) => vertraegt(s, t) && t.seiten[t.seiten.length - 1].platz < s.platz && !t.seiten.some((x) => x.summen.includes("ausfuehrung"))
      && s.tab.zeilen.filter((z) => z.nummer && t.zeilen.some((y) => y.nummer === z.nummer)).length * 2 < s.tab.zeilen.length, "fortsetzung-angenommen");
  }
  // Nur noch der Fußteil ist auf die nächste Seite gerutscht, ganz oder mittendurch.
  const reste = seiten.filter((s) => s.art === "ohne-tabelle" && !s.tab.zeilen.length && s.summen.length);
  const { fest, unklar } = verteile(reste, teile, (s, t) => {
    const da = t.seiten.flatMap((x) => x.summen);
    return t.seiten[t.seiten.length - 1].platz < s.platz && !widerspruch(t.kopf, s.kopf)
      && ((!da.includes("ausfuehrung") && s.summen.includes("ausfuehrung")) || !s.summen.some((k) => da.includes(k)));
  });
  for (const [s, t] of fest) haenge(t, s, "summen");
  for (const l of unklar.values()) l.forEach((t) => t.hinweise.add("zuordnung-unklar"));

  // ---- 2. Welche Tabellen sind EIN Bogen?
  const vorn = (t: Teil) => Math.min(...t.seiten.map((s) => s.seite));
  teile.sort((a, b) => vorn(a) - vorn(b));
  const quer = teile.filter((t) => !t.hochkant);
  // Im Querformat stehen alle Kampfgerichte auf einem Blatt. Spricht nichts dagegen, dass zwei
  // Blätter zusammengehören, sagt es der Hinweis — an beiden, denn vielleicht fehlt einem etwas.
  quer.forEach((a, i) => quer.slice(0, i).forEach((b) => { if (!widerspruch(a.kopf, b.kopf)) [a, b].forEach((t) => t.hinweise.add("zuordnung-unklar")); }));
  const boegen: Bogen[] = [...quer.map((t) => [t]), ...gruppiere(teile.filter((t) => t.hochkant))].map((l) => {
    const kopf = leererKopf();
    for (const t of l) for (const f of KOPF_FELDER) kopf[f] ??= t.kopf[f];
    return { hochkant: l[0].hochkant, kopf, teile: l, hinweise: new Set(l.flatMap((t) => [...t.hinweise])) };
  }).sort((a, b) => vorn(a.teile[0]) - vorn(b.teile[0]));
  boegen.forEach((b, i) => b.teile.forEach((t, j) => {
    for (const s of t.seiten) s.bogen = i + 1;
    t.seiten[0].art = j ? "kampfgericht" : i ? "weiterer-bogen" : "bogen";
  }));
  for (const [s, von] of doppelt) { s.bogen = von.bogen; boegen[von.bogen! - 1].hinweise.add("seite-doppelt"); }

  // Stehen auf einer übergangenen Seite Übungsnummern, fehlt womöglich etwas. Das darf nicht still
  // passieren: ohne diesen Hinweis fiel ein ganzer Bogen weg, und der Rest galt als sicher.
  const nummern = (s: Seite) => s.items.filter((i) => /^(?:\d{1,3}\s+|\d{2})?\d{4}[a-z](?:\s|$)/i.test(i.text)).length;
  if (seiten.some((s) => s.art === "ohne-tabelle" && nummern(s) >= 3)) for (const h of [hinweise, ...boegen.map((b) => b.hinweise)]) h.add("seite-ungelesen");
  if (boegen.length > 1) hinweise.add("mehrere-boegen");
  return { seiten, boegen, hinweise };
}

// MARK: Randzeilen und gedruckte Summen

const ZEICHEN: Record<string, number> = { X: 0.2, W: 0.5, S: 1, K: 2 };
const KG = ["kg1", "kg2", "kg3"];
const abzug = (kg: any) => Object.entries(ZEICHEN).reduce((s, [z, w]) => s + (kg?.[z] ?? 0) * w, 0);

/// Eine Zeile, die NUR ganze Zahlen in den Zeichenspalten trägt — Randabzug oder Anzahlen.
function nurZeichen(line: Line | undefined, cols: Record<string, number>): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const it of line?.items ?? []) {
    const col = classify(it.x + (it.width || 0) / 2, cols, 15);
    if (!col || !(col.slice(0, -1) in ZEICHEN) || !/^\d{1,3}$/.test(it.text)) return null;
    out[col] = parseInt(it.text, 10);
  }
  return Object.keys(out).length ? out : null;
}

/// Was der Bogen selbst über seine Summen sagt; `null` heißt: nicht gedruckt.
type Gedruckt = {
  footer: Record<string, number[]>; punkte: number | null; ergebnis: (number | null)[];
  ende: number | null; durch: number | null; zeichen: Record<string, number> | null; gesamt: boolean;
  /// Hochkant: die Ergebnisse der anderen Kampfgerichte, „+ Ergebnis Jury 2".
  andere: Record<number, number>;
};

function leseSummen(teil: Teil, hochkant: boolean): Gedruckt {
  // Läuft die Tabelle über mehrere Seiten, gelten die Summen der LETZTEN Seite, die welche hat —
  // davor steht höchstens ein Übertrag.
  const footer: Record<string, number[]> = {};
  for (const s of teil.seiten) Object.assign(footer, parseFooter(s.items));
  const letzte = (re: RegExp) => teil.seiten.reduce<number | null>((v, s) => wertNeben(s.items, re) ?? v, null);
  if (!hochkant) {
    return { footer, punkte: letzte(/^Aufgestellte\s+Punkte\s*:?/i), ergebnis: footer.ausgefahren ?? [],
      ende: letzte(/^Endergebnis\s*:?/i), durch: null, zeichen: null, gesamt: false, andere: {} };
  }
  // Hochkant nennt der Fuß die Anzahl je Zeichen: „12  ~ x 0,5 =". Leer heißt null Stück.
  const zeichen: Record<string, number> = {};
  for (const s of teil.seiten) for (const h of s.items) {
    const m = h.text.match(/^(?:(\d{1,3})\s+)?([X~|Oo○])\s*x\s*\d[.,]\d\s*=?$/);
    if (!m) continue;
    const links = s.items.find((i) => Math.abs(i.y - h.y) <= 4 && i.x < h.x && h.x - i.x < 45 && /^\d{1,3}$/.test(i.text));
    zeichen[({ X: "X", "~": "W", "|": "S" } as Record<string, string>)[m[2]] ?? "K"] = parseInt(m[1] ?? links?.text ?? "0", 10);
  }
  const stuecke = teil.seiten.flatMap((s) => s.items);
  const teiler = stuecke.map((i) => i.text.match(/^:\s*([1-4])\s*=/)?.[1]).find(Boolean);
  const andere: Record<number, number> = {};
  for (const i of stuecke) {
    const nr = i.text.match(/^\+\s*Ergebnis\s+(?:Jury|Kampfgericht|KG)\s*([1-9])\s*:?/i)?.[1];
    const v = nr ? letzte(new RegExp(`^\\+\\s*Ergebnis\\s+(?:Jury|Kampfgericht|KG)\\s*${nr}\\s*:?`, "i")) : null;
    if (nr && v !== null) andere[+nr] = v;
  }
  const abzugMitte = letzte(/^-\s*Gesamtabzug\s*:?/i), durch = teiler ? parseInt(teiler, 10) : null;
  // Der eigene Export kennt den Gesamt-Bogen: Zeichen aller Kampfgerichte in einer Summe, der
  // Abzug in der Mitte schon geteilt. Ohne diese Unterscheidung ginge das Ergebnis nicht auf.
  const gesamt = teil.kampfgericht === null && durch !== null && durch > 1 && abzugMitte !== null
    && footer.gesamtabzug?.length > 0 && Math.abs(footer.gesamtabzug[0] / durch - abzugMitte) < 0.011;
  return { footer, punkte: letzte(/^Schwierigkeits-?\s*Punkte\s*:?/i), ergebnis: [letzte(/^ERGEBNIS\s*:?$/i) ?? letzte(/^Ergebnis\s*:/i)],
    ende: letzte(/^:\s*[1-4]\s*=/), durch, zeichen: Object.keys(zeichen).length === 4 ? zeichen : null, gesamt, andere };
}

const nahe = (a: number, b: number) => Math.abs(a - b) < 0.016;
/// Stimmen gelesene und gedruckte Werte je Kampfgericht? Manche Berichte drucken bei jedem
/// Kampfgericht dasselbe MITTEL aller; dann wird das Mittel verglichen.
function passen(gelesen: number[], gedruckt: number[] | undefined): boolean[] | null {
  if (!gedruckt || gedruckt.length < gelesen.length) return null;
  const einzeln = gelesen.map((g, i) => nahe(g, gedruckt[i]));
  if (einzeln.every(Boolean) || gelesen.length < 2) return einzeln;
  const mittel = gelesen.reduce((a, b) => a + b, 0) / gelesen.length;
  return gedruckt.every((g) => g === gedruckt[0]) && nahe(mittel, gedruckt[0]) ? einzeln.map(() => true) : einzeln;
}

/// Die Abzüge vor der ersten und nach der letzten Übung eines Teils, dazu die gedruckte Zeile
/// mit den Anzahlen je Zeichen (Querformat), die gleich darunter steht.
function leseRand(teil: Teil, n: number, g: Gedruckt) {
  const mitZeilen = teil.seiten.filter((s) => s.tab.zeilen.length);
  const a = mitZeilen[0].tab, b = mitZeilen[mitZeilen.length - 1].tab;
  const vor = a.anker[0], nach = b.anker[b.anker.length - 1];
  let pre = vor > 0 ? edgeRowFrom(a.lines[vor - 1], a.raster.cols) : null;
  let post = nach + 1 < b.lines.length ? edgeRowFrom(b.lines[nach + 1], b.raster.cols) : null;
  let postZeile = nach + 1;
  const basis = KG.slice(0, n).map((k) => teil.zeilen.reduce((s, z) => s + abzug(z.row[k]), 0));
  const mit = (v: any, h: any) => basis.map((x, i) => x + abzug(v?.[KG[i]]) + abzug(h?.[KG[i]]));
  const soll = g.footer.ausfuehrung;
  const geht = (v: any, h: any) => passen(mit(v, h), soll)?.every(Boolean) ?? null;
  /// Wie weit die gelesene Ausführung insgesamt neben der gedruckten liegt.
  const daneben = (v: any, h: any) => soll?.length >= n ? Math.abs(mit(v, h).reduce((s, x, i) => s + x - soll[i], 0)) : null;

  // Direkt unter der letzten Übung steht auf manchen Berichten KEIN Randabzug, sondern die
  // Zeile mit den Anzahlen je Zeichen. Sie wurde bisher als Abzug gelesen: aus „12 13 6 7"
  // blieben 6 und 7 Wellen „nach Übung 30" stehen, drei und dreieinhalb Punkte zu viel.
  // Ob es stimmt, sagt die gedruckte Ausführung. Ist keine gedruckt, bleibt es offen (`unklar`).
  let unklar = false;
  if (post) {
    const z = nurZeichen(b.lines[nach + 1], b.raster.cols), belegt = geht(pre, post);
    const summe = (c: string) => teil.zeilen.reduce((s, r) => s + (r.row["kg" + c.slice(-1)]?.[c[0]] ?? 0), 0) + (pre?.["kg" + c.slice(-1)]?.[c[0]] ?? 0);
    const spalten = Object.keys(b.raster.cols).filter((c) => c[0] in ZEICHEN);
    const genau = z && spalten.every((c) => (z[c] ?? 0) === summe(c));
    // Fehlen Zeilen der Tabelle, ist die gedruckte Anzahl größer als das Gelesene, nie kleiner.
    const mindestens = z && Object.keys(z).length > 1 && spalten.some((c) => summe(c)) && spalten.every((c) => (z[c] ?? 0) >= summe(c));
    const ohneBesser = daneben(pre, null) !== null && daneben(pre, null)! < daneben(pre, post)!;
    const zweistellig = z && Object.values(z).some((v) => v > 9);
    if (zweistellig || ohneBesser || (genau && belegt === null) || (mindestens && belegt === false)) {
      unklar = !zweistellig && geht(pre, null) !== true;
      post = null;
    }
  }
  // Randzeilen, neben denen Text steht, blieben bisher liegen: der eigene Export schreibt „Vor
  // Übung 1" daneben, neuere Berichte wiederholen dort den Namen der letzten Übung, und nach
  // kurzen Programmen folgen leere nummerierte Zeilen. Mit der Beschriftung ist es eindeutig,
  // sonst zählt so eine Zeile nur, wenn die gedruckte Summe genau mit ihr aufgeht.
  const suche = (t: Tabelle, ab: number, schritt: number, beschriftet: RegExp, bestaetigt: (r: any) => boolean): { r: any; i: number } | null => {
    for (let i = ab; i >= 0 && i < t.lines.length; i += schritt) {
      const line = t.lines[i], grenze = Math.min(...Object.values(t.raster.cols)) - 15;
      if ((t.kopfY !== null && line.y <= t.kopfY + 1) || line.items.some((x) => FUSS.test(x.text))) return null;
      const text = line.items.filter((x) => x.x < grenze).map((x) => glatt(x.text));
      const werte = { y: line.y, items: line.items.filter((x) => x.x >= grenze) };
      const r = edgeRowFrom(werte, t.raster.cols);
      if (!r || Object.values(nurZeichen(werte, t.raster.cols) ?? {}).some((v) => v > 9)) continue;
      if (text.some((x) => beschriftet.test(x))) return { r, i };
      if (text.every((x) => /^\d{1,2}$/.test(x) || x === t.zeilen[t.zeilen.length - 1].name) && bestaetigt(r)) return { r, i };
    }
    return null;
  };
  const offen = () => geht(pre, post) === false;
  if (!pre) pre = suche(a, vor - 1, -1, /^Vor Übung \d+$/i, (r) => offen() && geht(r, post) === true)?.r ?? null;
  if (!post) {
    const p = suche(b, nach + 1, 1, /^Nach Übung \d+$/i, (r) => offen() && geht(pre, r) === true);
    if (p) { post = p.r; postZeile = p.i; }
  }

  // Was sonst noch an reinen Zeichenzeilen darunter steht, sind die Anzahlen je Zeichen.
  let anzahlen: Record<string, number> | null = null;
  if (!b.raster.hochkant) {
    const danach = [...b.lines.slice(nach + 1).filter((_, i) => !post || nach + 1 + i !== postZeile),
      ...teil.seiten.slice(teil.seiten.indexOf(mitZeilen[mitZeilen.length - 1]) + 1).flatMap((x) => x.tab.lines)];
    for (const l of danach) anzahlen = nurZeichen(l, b.raster.cols) ?? anzahlen;
  }
  return { pre, post, anzahlen, unklar };
}

// MARK: Prüfen und Antworten
//
// Eine Zeile gilt als `sicher`, wenn (1) sie für sich einwandfrei gelesen ist, samt Namen, und
// (2) jede gedruckte Summe, in die sie eingeht, mit den gelesenen Werten aufgeht. Sonst steht in
// `gruende`, woran es liegt:
//   an der Zeile    nummer-fehlt, name-unklar (umbrochen oder leer), zelle-unklar (Text neben den
//                   Spalten), zelle-doppelt, wert-unplausibel, abzug-passt-nicht (Prozent gegen
//                   „Pkt."), kampfgericht-fehlt (Blatt oder Zeile fehlt), punkte-verschieden
//   an einer Summe  summe-punkte, summe-schwierigkeit-kg2, summe-ausfuehrung-kg1,
//                   summe-ergebnis-kg1, anzahl-X-kg1 (Zahl der Kreuze, ebenso W/S/K): hier liegt
//                   der Fehler am ehesten; nicht-bestaetigt: die übrigen Zeilen, solange eine
//                   Summe nicht stimmt; nur-mittel (gedruckt ist nur das Mittel aller
//                   Kampfgerichte); nicht-pruefbar[-kg1] (keine Summe gedruckt)
//   an den Blättern zuordnung-unklar, kampfgericht-angenommen: von wem die Werte sind, ist offen
// `hinweise` meinen den Bogen. Mit einem aus HEMMT ist er nie `sicher`; dazu gesamt-bogen,
// fortsetzung-angenommen, seite-doppelt, kopf-gekuerzt, mehrere-boegen.
const HEMMT = ["zuordnung-unklar", "kampfgericht-fehlt", "kampfgericht-angenommen", "zeilen-passen-nicht", "rand-unklar", "seite-ungelesen"];

type Pruefung = { summe: string; kampfgericht: number | null; gelesen: number; gedruckt: number; stimmt: boolean; mittel?: true };
const OHNE_BLATT: Gedruckt = { footer: {}, punkte: null, ergebnis: [null], ende: null, durch: null, zeichen: null, gesamt: false, andere: {} };

/// Welche Zeile des Blattes gehört zu welcher Übung? Zuerst laufende Nummer UND Übungsnummer. Die
/// Übungsnummer allein reicht nur, wenn die Übung auf beiden Blättern genau einmal vorkommt —
/// sonst bekäme die erste von zwei gleichen Übungen die Werte der zweiten.
function paare(basis: Zeile[], blatt: Zeile[]): { paar: (Zeile | null)[]; rest: number } {
  const frei = new Set(blatt);
  const nimm = (x: Zeile | undefined) => { if (x) frei.delete(x); return x ?? null; };
  const einmal = (l: Zeile[], nummer: string | null) => l.filter((x) => x.nummer === nummer).length === 1;
  const paar = basis.map((z) => z.nr === null ? null : nimm(blatt.find((x) => frei.has(x) && x.nr === z.nr && x.nummer === z.nummer)));
  basis.forEach((z, i) => {
    if (paar[i]) return;
    const hier = blatt[i], ohneNr = z.nr === null || hier?.nr === null;
    if (hier && ohneNr && blatt.length === basis.length && hier.nummer === z.nummer && frei.has(hier)) paar[i] = nimm(hier);
    else if (einmal(basis, z.nummer) && einmal(blatt, z.nummer)) paar[i] = nimm(blatt.find((x) => frei.has(x) && x.nummer === z.nummer));
  });
  return { paar, rest: frei.size };
}

function antworte(b: Bogen) {
  // Ist die Nummer gedruckt, ist sie der Platz: fehlt das Blatt von Kampfgericht 2, bleibt kg2 leer,
  // und Kampfgericht 3 rückt nicht nach. Ein einzelnes Blatt steht wie bisher in kg1.
  const nummern = b.teile.map((t) => t.kampfgericht), hoechste = Math.max(...nummern.map((x) => x ?? 0));
  const benannt = b.hochkant && nummern.every((x) => x !== null) && new Set(nummern).size === nummern.length;
  const plaetze: (Teil | null)[] = benannt && b.teile.length > 1 && hoechste <= 4
    ? Array.from({ length: hoechste }, (_, i) => b.teile.find((t) => t.kampfgericht === i + 1) ?? null)
    : b.teile.slice().sort((x, y) => (x.kampfgericht ?? 0) - (y.kampfgericht ?? 0));
  const teile = plaetze.filter((t): t is Teil => t !== null);
  const summen = plaetze.map((t) => t ? leseSummen(t, b.hochkant) : OHNE_BLATT);
  const hinweise = b.hinweise;
  const belegt = (k: string) => teile[0].zeilen.some((z) => Object.keys(z.row[k]).length > 0);
  // Das Querformat hat drei Spaltengruppen, mehr Kampfgerichte kann es dort nicht geben.
  const n = b.hochkant ? plaetze.length
    : Math.min(3, Math.max(1, summen[0].footer.ausgefahren?.length ?? 0, summen[0].footer.ausfuehrung?.length ?? 0, belegt("kg3") ? 3 : belegt("kg2") ? 2 : 0));
  const rand = plaetze.map((t, i) => t ? leseRand(t, b.hochkant ? 1 : n, summen[i]) : { pre: null, post: null, anzahlen: null, unklar: false });
  if (rand.some((r) => r.unklar)) hinweise.add("rand-unklar");
  const kgNamen = Array.from({ length: Math.max(3, n) }, (_, i) => `kg${i + 1}`);

  // Je Kampfgericht ein eigenes Blatt: die Zeilen gehören über die Nummern zusammen, nicht über
  // ihre Stelle — fehlt auf einem Blatt eine, rutscht sonst alles darunter eine hoch.
  const basis = teile.reduce((x, t) => t.zeilen.length > x.zeilen.length ? t : x, teile[0]).zeilen;
  const partner = plaetze.map((t) => {
    if (!t || !b.hochkant) return t ? t.zeilen : basis.map(() => null);
    const { paar, rest } = paare(basis, t.zeilen);
    if (rest) hinweise.add("zeilen-passen-nicht");
    return paar;
  });

  const zeilen = basis.map((z, i) => {
    if (!b.hochkant || teile.length === 1) return { row: z.row, z, seiten: [z.seite], gruende: new Set(z.gruende) };
    const blaetter = partner.map((p) => p[i]);
    const { points, code, name } = z.row;
    const row: any = { points };
    kgNamen.forEach((k, j) => { row[k] = blaetter[j]?.row.kg1 ?? {}; });
    const gruende = new Set(blaetter.flatMap((x) => x?.gruende ?? ["kampfgericht-fehlt"]));
    if (blaetter.some((x) => x && x.row.points !== points)) gruende.add("punkte-verschieden");
    return { row: { ...row, code, name }, z, seiten: blaetter.flatMap((x) => x ? [x.seite] : []), gruende };
  });
  const randZeile = (seite: "pre" | "post") => {
    if (!b.hochkant || teile.length === 1) return rand[0][seite];
    if (!rand.some((r) => r[seite])) return null;
    return Object.fromEntries(kgNamen.map((k, j) => [k, rand[j]?.[seite]?.kg1 ?? {}]));
  };
  const randVor: any = randZeile("pre"), randNach: any = randZeile("post");
  const footer: Record<string, number[]> = {};
  if (teile.length === 1) Object.assign(footer, summen[0].footer);
  else for (const key of ["ausfuehrung", "schwierigkeit", "gesamtabzug", "ausgefahren"]) {
    // Die Stelle in der Liste IST das Kampfgericht. Fehlt eine Zahl, endet die Liste davor.
    const werte: (number | undefined)[] = summen.map((s) => s.footer[key]?.[0]);
    const bis = werte.indexOf(undefined);
    const liste = werte.slice(0, bis < 0 ? undefined : bis) as number[];
    if (liste.length) footer[key] = liste;
  }

  // ---- 1. Die Zeile für sich, und ob die Blätter überhaupt zusammengehören
  const gesamt = summen.some((s) => s.gesamt);
  if (gesamt) hinweise.add("gesamt-bogen");
  if (teile.length > 1 && !benannt) hinweise.add("kampfgericht-angenommen");
  const mehrereSeiten = teile.reduce((s, t) => s + t.seiten.length, 0) > 1;
  zeilen.forEach(({ row, z, gruende }, i) => {
    if (!z.nummer) gruende.add("nummer-fehlt");
    if (mehrereSeiten && hinweise.has("zuordnung-unklar")) gruende.add("zuordnung-unklar");
    if (hinweise.has("kampfgericht-angenommen")) gruende.add("kampfgericht-angenommen");
    for (const k of kgNamen) {
      const w = row[k] ?? {};
      const zeichenOk = ["X", "W", "S", "K"].every((c) => w[c] === undefined || (Number.isInteger(w[c]) && w[c] > 0 && (gesamt || w[c] < 10)));
      const prozentOk = w.p === undefined || (gesamt ? w.p > 0 && w.p % 10 === 0 : [10, 50, 100].includes(w.p));
      // Taktische Werte sind immer eine Aufwertung.
      if (!zeichenOk || !prozentOk || (w.T !== undefined && w.T <= row.points)) gruende.add("wert-unplausibel");
    }
    // Hochkant steht neben dem Prozentwert der Abzug, der daraus folgt.
    if (b.hochkant) partner.forEach((p, j) => {
      const x = p[i];
      if (!x || plaetze[j]!.seiten[0].tab.raster.pkt === null) return;
      const soll = (x.row.kg1.T ?? x.row.points) * (x.row.kg1.p ?? 0) / 100;
      if (x.pkt === null ? soll > 0 : !nahe(soll, x.pkt)) gruende.add("abzug-passt-nicht");
    });
  });

  // ---- 2. Alle Zeilen gegen die gedruckten Summen
  const pruefung: Pruefung[] = [];
  /// Stimmt eine Summe nicht, ist KEINE Zeile bestätigt. `wen` grenzt nur ein, wo der Fehler am
  /// ehesten liegt: zwei Fehler können sich überlagern, dann stimmt die Eingrenzung nicht mehr.
  const zweifel = (grund: string, wen: (r: any) => boolean = () => true) => zeilen.forEach((z) => { z.gruende.add(wen(z.row) ? grund : "nicht-bestaetigt"); });
  const vergleiche = (summe: string, kg: number | null, gelesen: number, gedruckt: number | null | undefined, stimmt?: boolean) => {
    if (gedruckt === null || gedruckt === undefined) return null;
    const ok = stimmt ?? nahe(gelesen, gedruckt);
    pruefung.push({ summe, kampfgericht: kg, gelesen: r2(gelesen), gedruckt, stimmt: ok, ...(ok && !nahe(gelesen, gedruckt) ? { mittel: true } : {}) });
    return ok;
  };
  const punkte = zeilen.reduce((s, z) => s + z.row.points, 0);
  const punkteOk = summen.map((s, i) => i && s.punkte === summen[0].punkte ? null : vergleiche("punkte", b.hochkant && teile.length > 1 ? i + 1 : null, punkte, s.punkte));
  if (punkteOk.includes(false)) zweifel("summe-punkte");
  else if (!punkteOk.includes(true)) zweifel("nicht-pruefbar");

  const kgs = kgNamen.slice(0, n);
  const anerkannt = kgs.map((k) => zeilen.reduce((s, z) => s + (z.row[k].T ?? z.row.points), 0));
  const schw = kgs.map((k) => zeilen.reduce((s, z) => s + (z.row[k].T ?? z.row.points) * (z.row[k].p ?? 0) / 100, 0));
  const ausf = kgs.map((k) => zeilen.reduce((s, z) => s + abzug(z.row[k]), 0) + abzug(randVor?.[k]) + abzug(randNach?.[k]));
  const teiler = gesamt ? summen[0].durch ?? 1 : 1;
  const erg = kgs.map((_, i) => anerkannt[i] - (schw[i] + ausf[i]) / teiler);
  const ergGedruckt = b.hochkant ? summen.map((s) => s.ergebnis[0] ?? null) : kgs.map((_, i) => summen[0].ergebnis[i] ?? null);
  // Hochkant steht jede Summe auf ihrem eigenen Blatt; nur das Querformat druckt manchmal ein Mittel.
  const gedruckt = (key: string) => (i: number): number | undefined => b.hochkant ? summen[i].footer[key]?.[0] : footer[key]?.[i];
  const gleichauf = (werte: number[], gedr: number[] | undefined) => b.hochkant ? null : passen(werte, gedr);
  const schwSoll = gedruckt("schwierigkeit"), ausfSoll = gedruckt("ausfuehrung");
  const schwOk = gleichauf(schw, footer.schwierigkeit), ausfOk = gleichauf(ausf, footer.ausfuehrung);
  const ergOk = gleichauf(erg, ergGedruckt.every((x) => x !== null) ? ergGedruckt as number[] : undefined);

  kgs.forEach((k, i) => {
    if (!plaetze[b.hochkant ? i : 0]) return;
    const kg = i + 1, g = `-kg${kg}`;
    // Ist MEHR gelesen als gedruckt, steckt der Fehler am ehesten in einer Zeile, die etwas trägt.
    // Ist es weniger, fehlt ein Zeichen — und das kann in jeder Zeile fehlen.
    const s = vergleiche("schwierigkeit", kg, schw[i], schwSoll(i), schwOk?.[i]);
    // Steht überall nur das Mittel, bleibt offen, WELCHES Kampfgericht abgewertet hat.
    const nurMittel = (ok: boolean | null, felder: string[]) => {
      if (ok && pruefung[pruefung.length - 1].mittel) zeilen.forEach((z) => { if (felder.some((c) => kgs.some((x) => z.row[x][c] !== z.row[k][c]))) z.gruende.add("nur-mittel"); });
    };
    nurMittel(s, ["p", "T"]);
    if (s === false) zweifel("summe-schwierigkeit" + g, schw[i] > schwSoll(i)! ? (r) => !!(r[k].p || r[k].T) : undefined);
    const a = vergleiche("ausfuehrung", kg, ausf[i], ausfSoll(i), ausfOk?.[i]);
    const anzahlen = b.hochkant ? summen[i].zeichen : rand[0].anzahlen && Object.fromEntries(Object.keys(ZEICHEN).map((c) => [c, rand[0].anzahlen![c + kg] ?? 0]));
    if (!anzahlen) nurMittel(a, Object.keys(ZEICHEN));
    let eingegrenzt = false;
    for (const c of anzahlen ? Object.keys(ZEICHEN) : []) {
      const ist = zeilen.reduce((x, z) => x + (z.row[k][c] ?? 0), 0) + (randVor?.[k]?.[c] ?? 0) + (randNach?.[k]?.[c] ?? 0);
      if (!ist && !anzahlen![c]) continue;
      if (vergleiche("anzahl-" + c, kg, ist, anzahlen![c]) === false) {
        zweifel("anzahl-" + c + g, ist > anzahlen![c] ? (r) => !!r[k][c] : undefined);
        eingegrenzt = true;
      }
    }
    if (a === false && !eingegrenzt) zweifel("summe-ausfuehrung" + g, ausf[i] > ausfSoll(i)! ? (r) => abzug(r[k]) > 0 : undefined);
    if (s === null || a === null) zweifel("nicht-pruefbar" + g);
    // Bleibt nur das Ergebnis übrig, liegt es am taktischen Wert.
    const e = vergleiche("ergebnis", kg, erg[i], ergGedruckt[i], ergOk?.[i]);
    if (e === false && s !== false && a !== false && !punkteOk.includes(false)) zweifel("summe-ergebnis" + g, erg[i] > ergGedruckt[i]! ? (r) => !!r[k].T : undefined);
  });

  // ---- 3. Endergebnis: gedruckt, sonst das Mittel der gedruckten Einzelergebnisse
  const mittel = ergGedruckt.length && ergGedruckt.every((x) => x !== null) ? r2((ergGedruckt as number[]).reduce((s, x) => s + x, 0) / ergGedruckt.length) : null;
  const ende = summen.map((s) => s.ende).find((x) => x !== null) ?? null;
  const durch = gesamt ? null : summen.map((s) => s.durch).find((x) => x !== null) ?? null;
  const fehlend = benannt ? Array.from({ length: Math.max(hoechste, durch ?? 0) }, (_, i) => i + 1).filter((x) => !nummern.includes(x)) : [];
  if (b.hochkant && (fehlend.length || (durch ?? 0) > teile.length)) hinweise.add("kampfgericht-fehlt");
  const vollstaendig = !hinweise.has("kampfgericht-fehlt");
  if (vollstaendig && mittel !== null && ende !== null) vergleiche("endergebnis", null, mittel, ende);
  const endergebnis = ende ?? (vollstaendig ? mittel : null);
  if (KOPF_FELDER.some((f) => b.kopf[f]?.endsWith("…"))) hinweise.add("kopf-gekuerzt");

  return {
    alt: {
      rows: zeilen.map(({ row, z, seiten, gruende }) => ({
        ...row, seite: seiten[0], seiten, nr: z.nr, uebungsnummer: z.nummer, uebungsname: z.name || null,
        sicher: gruende.size === 0, gruende: [...gruende],
      })),
      edgePre: randVor, edgePost: randNach, footer,
    },
    neu: {
      randVor, randNach,
      format: b.hochkant ? "hochkant" : "quer", kampfgerichte: n,
      kampfgerichtNummern: b.hochkant ? plaetze.map((t, i) => t ? t.kampfgericht : i + 1) : kgs.map((_, i) => i + 1), fehlendeKampfgerichte: fehlend,
      kopf: b.kopf,
      ergebnis: { aufgestellt: summen.map((s) => s.punkte).find((x) => x !== null) ?? null, endergebnis, gedruckt: ende !== null || (endergebnis !== null && n === 1), jeKampfgericht: ergGedruckt },
      sicher: zeilen.length > 0 && zeilen.every((z) => z.gruende.size === 0) && pruefung.every((p) => p.stimmt) && !HEMMT.some((h) => hinweise.has(h)),
      pruefung, hinweise: [...hinweise],
    },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const { pdf } = await req.json();
    if (!pdf) return new Response(JSON.stringify({ error: "no pdf" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });
    const bin = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
    const doc = await getDocumentProxy(bin);
    // Jede Seite für sich: die Koordinaten fangen auf jeder Seite von vorn an, in EINER Liste
    // lägen zwei Seiten übereinander und die Werte der zweiten überschrieben still die der ersten.
    const alle: { seite: number; items: Item[] }[] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const items: Item[] = [];
      for (const it of tc.items as any[]) {
        if (!it.str || !it.str.trim()) continue;
        items.push({ text: it.str.trim(), x: it.transform[4], y: vp.height - it.transform[5], width: it.width || 0 });
      }
      alle.push({ seite: p, items });
    }
    const itemCount = alle.reduce((s, x) => s + x.items.length, 0);
    const { seiten, boegen, hinweise } = ordne(alle);
    // Oben steht der erste Bogen — so sieht ihn auch eine App, die nur einen kennt.
    const [erster, ...weitere] = boegen.map(antworte);
    const beschrieben = seiten.filter((s) => s.items.length);
    if (erster && RAND_WIE_BISHER && beschrieben.length === 1) {
      const { lines, anker, raster } = beschrieben[0].tab;
      erster.alt.edgePre = edgeRowFrom(lines[anker[0] - 1], raster.cols);
      erster.alt.edgePost = edgeRowFrom(lines[anker[anker.length - 1] + 1], raster.cols);
    }
    // Ohne eine einzige Übungszeile bleibt, was Kopf und Fuß hergeben.
    const footer = alle.map((x) => parseFooter(x.items)).find((f) => Object.keys(f).length) ?? {};
    const leer = { rows: [], edgePre: null, edgePost: null, footer };
    const ende = alle.map((x) => wertNeben(x.items, /^Endergebnis\s*:?/i)).find((v) => v !== null) ?? null;
    const neu = erster?.neu ?? { randVor: null, randNach: null, format: null, kampfgerichte: 0, kampfgerichtNummern: [], fehlendeKampfgerichte: [],
      kopf: seiten.map((s) => s.kopf).find((k) => Object.values(k).some(Boolean)) ?? leererKopf(),
      ergebnis: { aufgestellt: null, endergebnis: ende, gedruckt: ende !== null, jeKampfgericht: [] }, sicher: false, pruefung: [], hinweise: [] };
    return new Response(JSON.stringify({
      ...(erster?.alt ?? leer), itemCount, ...neu, hinweise: [...new Set([...neu.hinweise, ...hinweise])],
      seiten: seiten.map((s) => ({ seite: s.seite, art: s.art, bogen: s.bogen, kampfgericht: s.kampfgericht })),
      weitereBoegen: weitere.map((w) => ({ ...w.alt, ...w.neu })),
    }), { headers: { ...cors, "Content-Type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });
  }
});
