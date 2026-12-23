// Erzeugt die App-Store-Screenshots unter fastlane/screenshots/de-DE/.
//
//   npm run screenshots
//
// Startet die Web-App mit Vite, füllt sie mit Beispielzahlen, fotografiert sie
// in Google Chrome (headless) und setzt Überschrift, Geräterahmen und
// Statusleiste darum. iPhone 6,9″ (1320 × 2868) und iPad 13″ (2048 × 2732).
// Braucht nur ein installiertes Google Chrome, kein Xcode.
//
//   npm run screenshots web
//
// macht die Bilder für die Webseite (public/zaehlbrett/img/, WebP): die echten
// Simulator-Screenshots aus fastlane/screenshots/de-DE und, nur für die Webseite,
// aus docs/zaehlbrett-screenshots (Repo-Wurzel) in einem iPhone-Rahmen
// mit den Maßen des iPhone 17 Pro Max. An den Screenshots selbst wird nichts geändert.

import { createServer } from "vite";
import puppeteer from "puppeteer-core";
import { readFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "fastlane/screenshots/de-DE");
const CHROME = process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

// ---- Beispieldaten ----
const NOTE_VALUES = [50000, 20000, 10000, 5000, 2000, 1000, 500];
const COIN_VALUES = [200, 100, 50, 20, 10, 5, 2, 1];
const sum = (c, vals) => vals.reduce((s, v) => s + v * (c[v] || 0), 0);
const MAIN = {
  10000: 1, 5000: 4, 2000: 11, 1000: 17, 500: 14,
  200: 23, 100: 31, 50: 19, 20: 27, 10: 34, 5: 18, 2: 22, 1: 13,
};
// Grob verteilte Stückelung für die älteren Einträge (aufgeklappt wird nur der erste).
function spread(notes, coins) {
  const c = {};
  let n = notes;
  for (const v of [5000, 2000, 1000, 500]) { const k = Math.floor(n / v / 2) || Math.floor(n / v); c[v] = k; n -= k * v; }
  let m = coins;
  for (const v of COIN_VALUES) { const k = Math.floor(m / v / 2) || Math.floor(m / v); c[v] = k; m -= k * v; }
  return c;
}
const at = (d, h, min) => new Date(2026, 10, d, h, min).getTime();
function entry(time, counts) {
  const notes = sum(counts, NOTE_VALUES), coins = sum(counts, COIN_VALUES);
  return { id: String(time), at: time, counts, total: notes + coins, notes, coins };
}
const HISTORY = [
  entry(at(29, 18, 42), MAIN),
  entry(at(28, 18, 15), spread(54000, 8159)),
  entry(at(27, 19, 3), spread(75000, 9486)),
  entry(at(26, 18, 27), spread(60000, 7207)),
  entry(at(25, 18, 50), spread(50500, 8689)),
];
const NOW = at(29, 18, 50);

// ---- Geräte ----
const DEVICES = {
  iphone: {
    W: 1320, H: 2868, cssW: 440, frameW: 1090, frameTop: 700, bezel: 30, radius: 150, inner: 122,
    status: 58, statusFont: 17, title: 108, sub: 50, island: true, word: "iPhone",
  },
  ipad: {
    W: 2048, H: 2732, cssW: 1024, frameW: 1760, frameTop: 640, bezel: 40, radius: 96, inner: 58,
    status: 32, statusFont: 15, title: 136, sub: 60, island: false, word: "iPad",
  },
};

const SHOTS = {
  iphone: [
    { file: "01-zaehlen", t: "Stückzahl eintippen.<br>Summe ablesen.", s: "Zählbrett rechnet jede Stückelung und die<br>Gesamtsumme sofort aus.", scroll: "top" },
    { file: "02-muenzen", t: "Jede Münze zählt.<br>Bis zum Cent.", s: "Alle Euro-Münzen von 2 € bis 1 ct, mit + und<br>– oder per Zahlentastatur.", scroll: "#list-coins" },
    { file: "03-gespeichert", t: "Kassenabschluss<br>gespeichert.", s: "Jede Zählung mit Datum, Uhrzeit und<br>Aufstellung zum Nachschauen.", scroll: ".hist-item", open: true },
    { file: "04-offline", t: "Ohne Konto.<br>Ohne Internet.", s: "Deine Zählungen bleiben nur auf deinem<br>iPhone. Auch im Dunkelmodus.", scroll: "top", dark: true },
  ],
  ipad: [
    { file: "ipad-01-zaehlen", t: "Scheine und Münzen<br>auf einen Blick.", s: "Stückzahl eintippen – Zählbrett rechnet jede Stückelung<br>und die Gesamtsumme sofort aus.", scroll: "top" },
    { file: "ipad-02-gespeichert", t: "Kassenabschluss gespeichert.", s: "Jede Zählung mit Datum, Uhrzeit und<br>Aufstellung zum Nachschauen.", scroll: "#list-coins", open: true },
    { file: "ipad-03-offline", t: "Ohne Konto. Ohne Internet.", s: "Deine Zählungen bleiben nur auf deinem iPad.<br>Auch im Dunkelmodus.", scroll: "top", dark: true },
  ],
};

const font = (p) => "data:font/woff2;base64," + readFileSync(path.join(root, "node_modules", p)).toString("base64");
const GROTESK = font("@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2");
const INTER = font("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");

// Wie viele CSS-Pixel des App-Bildschirms im Bild sichtbar sind (der Rahmen läuft unten aus dem Bild).
function geometry(d) {
  const screenW = d.frameW - 2 * d.bezel;
  const scale = screenW / d.cssW;
  const visibleH = Math.floor((d.H - d.frameTop - d.bezel) / scale);
  return { screenW, scale, visibleH, appH: visibleH - d.status };
}

async function shootApp(browser, url, d, shot, appH = geometry(d).appH) {
  const page = await browser.newPage();
  await page.setViewport({ width: d.cssW, height: appH, deviceScaleFactor: 3 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: shot.dark ? "dark" : "light" }]);
  await page.evaluateOnNewDocument((now, draft, hist, settings) => {
    const Real = Date;
    globalThis.Date = class extends Real {
      constructor(...a) { super(...(a.length ? a : [now])); }
      static now() { return now; }
    };
    localStorage.clear();
    localStorage.setItem("CapacitorStorage.zaehlbrett.draft.v1", JSON.stringify(draft));
    localStorage.setItem("CapacitorStorage.zaehlbrett.history.v1", JSON.stringify(hist));
    if (settings) localStorage.setItem("CapacitorStorage.zaehlbrett.settings.v1", JSON.stringify(settings));
  }, NOW, MAIN, HISTORY, shot.settings || null);
  await page.goto(url, { waitUntil: "networkidle0" });
  await page.evaluate(() => document.fonts.ready);
  if (shot.open) await page.click(".hist-head");
  if (shot.click) { await page.click(shot.click); await new Promise((r) => setTimeout(r, 400)); }

  await page.evaluate((sel) => {
    document.getElementById("storage-note").textContent = "Gespeichert nur auf diesem Gerät.";
    if (sel === "top") return window.scrollTo(0, 0);
    const el = document.querySelector(sel);
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 12);
  }, shot.scroll);
  await new Promise((r) => setTimeout(r, 150));
  const png = await page.screenshot({ type: "png" });
  await page.close();
  return "data:image/png;base64," + Buffer.from(png).toString("base64");
}

function statusBar(d, dark) {
  const c = dark ? "#fff" : "#000";
  return `<div class="sb" style="color:${c}">
    <span>9:41</span>
    <svg viewBox="0 0 70 14" height="${d.statusFont * 0.8}" fill="${c}">
      <rect x="0" y="9" width="3" height="5" rx="1"/><rect x="5" y="6" width="3" height="8" rx="1"/>
      <rect x="10" y="3" width="3" height="11" rx="1"/><rect x="15" y="0" width="3" height="14" rx="1"/>
      <path d="M30 4.5a10 10 0 0 1 13 0l-1.6 1.7a7.6 7.6 0 0 0-9.8 0zM32.6 7.6a6 6 0 0 1 7.8 0l-1.6 1.7a3.6 3.6 0 0 0-4.6 0zM36.5 13.5l-2.2-2.3a3 3 0 0 1 4.4 0z"/>
      <rect x="49" y="1" width="18" height="12" rx="3.5" fill="none" stroke="${c}" stroke-opacity=".4"/>
      <rect x="51" y="3" width="14" height="8" rx="2"/><rect x="68" y="5" width="1.6" height="4" rx=".8" fill-opacity=".4"/>
    </svg>
  </div>`;
}

function compose(d, shot, img) {
  const g = geometry(d);
  const bg = shot.dark ? "#000" : "#EDEFEC";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    @font-face { font-family: G; src: url(${GROTESK}); font-weight: 300 700; }
    @font-face { font-family: I; src: url(${INTER}); font-weight: 100 900; }
    html, body { margin: 0; width: ${d.W}px; height: ${d.H}px; overflow: hidden; }
    body { background: linear-gradient(180deg, #17806A 0%, #0F6A56 100%); color: #fff; text-align: center; position: relative; }
    h1 { font: 700 ${d.title}px/1.08 G; letter-spacing: -0.015em; margin: ${Math.round(d.title * 1.05)}px 40px 0; }
    p { font: 500 ${d.sub}px/1.38 I; margin: ${Math.round(d.sub * 0.7)}px 40px 0; color: rgba(255,255,255,.88); }
    .frame { position: absolute; left: ${(d.W - d.frameW) / 2}px; top: ${d.frameTop}px; width: ${d.frameW}px;
      height: ${d.H}px; background: #0B0D0C; border-radius: ${d.radius}px; padding: ${d.bezel}px; box-sizing: border-box;
      box-shadow: 0 40px 120px rgba(0,0,0,.35), inset 0 0 0 4px #2A2E2C; }
    .screen { width: ${g.screenW}px; height: ${d.H}px; border-radius: ${d.inner}px; overflow: hidden; background: ${bg}; position: relative; }
    .inner { width: ${d.cssW}px; transform: scale(${g.scale}); transform-origin: 0 0; }
    .sb { height: ${d.status}px; display: flex; align-items: center; justify-content: space-between;
      padding: 0 ${d.island ? 34 : 22}px; font: 600 ${d.statusFont}px I; box-sizing: border-box; background: ${bg}; }
    .island { position: absolute; top: ${11 * g.scale}px; left: 50%; width: ${124 * g.scale}px; height: ${36 * g.scale}px;
      transform: translateX(-50%); background: #000; border-radius: 999px; }
    .inner img { display: block; width: ${d.cssW}px; }
  </style></head><body>
    <h1>${shot.t}</h1><p>${shot.s.replace("iPhone", d.word)}</p>
    <div class="frame"><div class="screen">
      <div class="inner">${statusBar(d, shot.dark)}<img src="${img}"></div>
      ${d.island ? '<div class="island"></div>' : ""}
    </div></div>
  </body></html>`;
}

// ---- Webseite: echter Screenshot im iPhone-Rahmen, freigestellt ----
// Alle Maße in Punkten (iPhone 17 Pro Max: Display 440 × 956 pt, Gerät 78,0 × 163,4 mm).
const PHONE = { w: 440, h: 956, radius: 62, bezel: 9.5, rim: 5.5, button: 2.6, island: { w: 126, h: 37, y: 14 } };
const WEB_DIR = path.resolve(root, "../docs/zaehlbrett-screenshots");
const WEB_SHOTS = [
  { file: "iphone-zaehlen", from: "01-zaehlen" },
  { file: "iphone-angaben", from: "03-angaben" },
  { file: "iphone-liste", from: "liste", dir: WEB_DIR },
  { file: "iphone-einstellungen", from: "einstellungen", dir: WEB_DIR },
  { file: "iphone-dunkel", from: "05-dunkel" },
];
// Rechteck mit Apples weich auslaufenden Ecken (kein einfacher Viertelkreis).
function squircle(x, y, w, h, r) {
  const R = x + w, B = y + h, p = (...n) => n.map((v) => +v.toFixed(3)).join(" ");
  const [a, b, c, d, e, f, g, i, j] = [1.528665, 1.088493, 0.868407, 0.669934, 0.065496, 0.631494, 0.074911, 0.372824, 0.169059].map((k) => k * r);
  return `M${p(x + a, y)}L${p(R - a, y)}C${p(R - b, y, R - c, y, R - d, y + e)}L${p(R - f, y + g)}C${p(R - i, y + j, R - j, y + i, R - g, y + f)}C${p(R, y + c, R, y + b, R, y + a)}`
    + `L${p(R, B - a)}C${p(R, B - b, R, B - c, R - e, B - d)}L${p(R - g, B - f)}C${p(R - j, B - i, R - i, B - j, R - f, B - g)}C${p(R - c, B, R - b, B, R - a, B)}`
    + `L${p(x + a, B)}C${p(x + b, B, x + c, B, x + d, B - e)}L${p(x + f, B - g)}C${p(x + i, B - j, x + j, B - i, x + g, B - f)}C${p(x, B - c, x, B - b, x, B - a)}`
    + `L${p(x, y + a)}C${p(x, y + b, x, y + c, x + e, y + d)}L${p(x + g, y + f)}C${p(x + j, y + i, x + i, y + j, x + f, y + g)}C${p(x + c, y, x + b, y, x + a, y)}Z`;
}
function composeWeb(img) {
  const { w, h, radius, bezel, rim, button, island } = PHONE, edge = bezel + rim;
  const W = w + 2 * (edge + button), H = h + 2 * edge, x = button + edge, y = edge;
  const shape = (o) => squircle(x - o, y - o, w + 2 * o, h + 2 * o, radius + o);
  // Tasten: Mitte und Höhe wie beim Gerät (links Aktionstaste und Lautstärke, rechts Seitentaste).
  const keys = [[0, 180, 34], [0, 262, 64], [0, 342, 64], [1, 298, 104]]
    .map(([right, mid, len]) => `<rect x="${right ? W - button - 3 : 0}" y="${mid - len / 2}" width="${button + 3}" height="${len}" rx="1.6" fill="url(#key${right})"/>`).join("");
  const bands = [[0, 92], [1, 92], [0, H - 92], [1, H - 92]]
    .map(([right, at]) => `<rect x="${right ? W - button - rim : button}" y="${at - 2.5}" width="${rim - 0.6}" height="5" fill="#000" fill-opacity=".16"/>`).join("");
  const side = (id, flip) => `<linearGradient id="${id}" x1="${flip ? 1 : 0}" x2="${flip ? 0 : 1}"><stop offset="0" stop-color="#6F7376"/><stop offset=".45" stop-color="#C9CCCE"/><stop offset="1" stop-color="#8B8F92"/></linearGradient>`;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{display:block}</style></head><body>
  <svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>${side("key0", false)}${side("key1", true)}
      <linearGradient id="metal" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#F3F4F5"/><stop offset=".3" stop-color="#C4C8CA"/><stop offset=".55" stop-color="#E4E6E7"/><stop offset=".8" stop-color="#AEB2B5"/><stop offset="1" stop-color="#D9DBDC"/></linearGradient>
      <clipPath id="display"><path d="${shape(0)}"/></clipPath></defs>
    ${keys}
    <path d="${shape(edge)}" fill="#7C8083"/><path d="${shape(edge - 0.6)}" fill="url(#metal)"/>${bands}
    <path d="${shape(bezel + 1.1)}" fill="#5A5E61"/><path d="${shape(bezel + 0.4)}" fill="#050505"/>
    <image href="${img}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" clip-path="url(#display)"/>
    <rect x="${x + (w - island.w) / 2}" y="${y + island.y}" width="${island.w}" height="${island.h}" rx="${island.h / 2}" fill="#000"/>
  </svg></body></html>`;
}
async function webImages() {
  const webDir = path.resolve(root, "../public/zaehlbrett/img"), browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const width = PHONE.w + 2 * (PHONE.bezel + PHONE.rim + PHONE.button), height = PHONE.h + 2 * (PHONE.bezel + PHONE.rim);
  mkdirSync(webDir, { recursive: true });
  try {
    for (const shot of WEB_SHOTS) {
      const img = "data:image/png;base64," + readFileSync(path.join(shot.dir || outDir, shot.from + ".png")).toString("base64");
      const page = await browser.newPage(), file = path.join(webDir, shot.file + ".webp");
      await page.setViewport({ width: Math.ceil(width), height: Math.ceil(height), deviceScaleFactor: 2 });
      await page.setContent(composeWeb(img), { waitUntil: "load" });
      await page.screenshot({ path: file, type: "webp", quality: 88, omitBackground: true });
      await page.close();
      console.log("✓", path.relative(root, file));
    }
  } finally { await browser.close(); }
}
if (process.argv[2] === "web") { await webImages(); process.exit(0); }

// Fester Bereich statt „port: 0“: Vite versteht 0 als „nicht gesetzt“ und nimmt 5173.
// Dort läuft oft schon ArtCyc, und „localhost“ zeigt dann mal auf die eine, mal auf die andere App.
const server = await createServer({
  root, logLevel: "error",
  server: { host: "127.0.0.1", port: 5373 + Math.floor(Math.random() * 90), strictPort: true },
});
await server.listen();
const url = server.resolvedUrls.local[0];
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
mkdirSync(outDir, { recursive: true });
try {
  const only = process.argv[2];
  for (const [name, d] of Object.entries(DEVICES)) {
    if (only && only !== name) continue;
    for (const shot of SHOTS[name]) {
      const img = await shootApp(browser, url, d, shot);
      const page = await browser.newPage();
      await page.setViewport({ width: d.W, height: d.H, deviceScaleFactor: 1 });
      await page.setContent(compose(d, shot, img), { waitUntil: "load" });
      await page.evaluate(() => document.fonts.ready);
      const file = path.join(outDir, shot.file + ".png");
      await page.screenshot({ path: file, type: "png" });
      await page.close();
      console.log("✓", path.relative(root, file));
    }
  }
} finally {
  await browser.close();
  await server.close();
}
