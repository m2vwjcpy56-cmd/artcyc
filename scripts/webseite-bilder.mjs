// Setzt die App-Aufnahmen der Startseite in einen iPhone-Rahmen.
//
//   node scripts/webseite-bilder.mjs
//
// Liest docs/webseite-aufnahmen/*.png (1320 × 2868, iPhone 17 Pro Max) und schreibt
// public/webseite/iphone-*.webp (952 × 1972, durchsichtiger Rand). An den Aufnahmen
// selbst wird nichts geändert. Rahmen und Maße sind dieselben wie auf der
// Zählbrett-Seite (zaehlbrett/scripts/store-screenshots.mjs, Teil „web“), nur
// ohne Chrome: sharp zeichnet das SVG.
//
// Aufnahmen austauschen: Datei mit gleichem Namen in docs/webseite-aufnahmen
// ablegen, Skript laufen lassen, fertig. Regeln: Beispieldaten statt echter
// Personen, dunkle Fläche (die helle gibt es seit 1.3.8 nicht mehr).
import sharp from 'sharp';
import { mkdirSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VON = path.join(wurzel, 'docs/webseite-aufnahmen');
const NACH = path.join(wurzel, 'public/webseite');
const FAKTOR = 2;

// Alle Maße in Punkten (Display 440 × 956 pt).
const G = { w: 440, h: 956, radius: 62, bezel: 9.5, rim: 5.5, button: 2.6, insel: { w: 126, h: 37, y: 14 } };

// Rechteck mit Apples weich auslaufenden Ecken (kein einfacher Viertelkreis).
function squircle(x, y, w, h, r) {
  const R = x + w, B = y + h, p = (...n) => n.map(v => +v.toFixed(3)).join(' ');
  const [a, b, c, d, e, f, g, i, j] = [1.528665, 1.088493, 0.868407, 0.669934, 0.065496, 0.631494, 0.074911, 0.372824, 0.169059].map(k => k * r);
  return `M${p(x + a, y)}L${p(R - a, y)}C${p(R - b, y, R - c, y, R - d, y + e)}L${p(R - f, y + g)}C${p(R - i, y + j, R - j, y + i, R - g, y + f)}C${p(R, y + c, R, y + b, R, y + a)}`
    + `L${p(R, B - a)}C${p(R, B - b, R, B - c, R - e, B - d)}L${p(R - g, B - f)}C${p(R - j, B - i, R - i, B - j, R - f, B - g)}C${p(R - c, B, R - b, B, R - a, B)}`
    + `L${p(x + a, B)}C${p(x + b, B, x + c, B, x + d, B - e)}L${p(x + f, B - g)}C${p(x + i, B - j, x + j, B - i, x + g, B - f)}C${p(x, B - c, x, B - b, x, B - a)}`
    + `L${p(x, y + a)}C${p(x, y + b, x, y + c, x + e, y + d)}L${p(x + g, y + f)}C${p(x + j, y + i, x + i, y + j, x + f, y + g)}C${p(x + c, y, x + b, y, x + a, y)}Z`;
}

function rahmen(bild) {
  const { w, h, radius, bezel, rim, button, insel } = G, rand = bezel + rim;
  const W = w + 2 * (rand + button), H = h + 2 * rand, x = button + rand, y = rand;
  const form = o => squircle(x - o, y - o, w + 2 * o, h + 2 * o, radius + o);
  const tasten = [[0, 180, 34], [0, 262, 64], [0, 342, 64], [1, 298, 104]]
    .map(([re, mitte, l]) => `<rect x="${re ? W - button - 3 : 0}" y="${mitte - l / 2}" width="${button + 3}" height="${l}" rx="1.6" fill="url(#t${re})"/>`).join('');
  const fugen = [[0, 92], [1, 92], [0, H - 92], [1, H - 92]]
    .map(([re, at]) => `<rect x="${re ? W - button - rim : button}" y="${at - 2.5}" width="${rim - 0.6}" height="5" fill="#000" fill-opacity=".16"/>`).join('');
  const seite = (id, um) => `<linearGradient id="${id}" x1="${um ? 1 : 0}" x2="${um ? 0 : 1}"><stop offset="0" stop-color="#6F7376"/><stop offset=".45" stop-color="#C9CCCE"/><stop offset="1" stop-color="#8B8F92"/></linearGradient>`;
  return { W, H, svg: `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs>${seite('t0', false)}${seite('t1', true)}
      <linearGradient id="metall" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#F3F4F5"/><stop offset=".3" stop-color="#C4C8CA"/><stop offset=".55" stop-color="#E4E6E7"/><stop offset=".8" stop-color="#AEB2B5"/><stop offset="1" stop-color="#D9DBDC"/></linearGradient>
      <clipPath id="display"><path d="${form(0)}"/></clipPath></defs>
    ${tasten}
    <path d="${form(rand)}" fill="#7C8083"/><path d="${form(rand - 0.6)}" fill="url(#metall)"/>${fugen}
    <path d="${form(bezel + 1.1)}" fill="#5A5E61"/><path d="${form(bezel + 0.4)}" fill="#050505"/>
    <image xlink:href="${bild}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" clip-path="url(#display)"/>
    <rect x="${x + (w - insel.w) / 2}" y="${y + insel.y}" width="${insel.w}" height="${insel.h}" rx="${insel.h / 2}" fill="#000"/>
  </svg>` };
}

mkdirSync(NACH, { recursive: true });
for (const datei of readdirSync(VON).filter(f => f.endsWith('.png')).sort()) {
  // Erst auf Zielgröße bringen: so rechnet sharp (Lanczos) die Schrift klein, nicht das SVG.
  const klein = await sharp(path.join(VON, datei)).resize(G.w * FAKTOR, G.h * FAKTOR, { fit: 'fill' }).png().toBuffer();
  const { W, H, svg } = rahmen('data:image/png;base64,' + klein.toString('base64'));
  const ziel = path.join(NACH, 'iphone-' + datei.replace(/\.png$/, '.webp'));
  const info = await sharp(Buffer.from(svg), { density: 72 * FAKTOR, limitInputPixels: false, unlimited: true })
    .resize(Math.ceil(W) * FAKTOR, Math.ceil(H) * FAKTOR).webp({ quality: 88, alphaQuality: 100, effort: 5 }).toFile(ziel);
  console.log(path.relative(wurzel, ziel), info.width + '×' + info.height, Math.round(info.size / 1024) + ' KB');
}
