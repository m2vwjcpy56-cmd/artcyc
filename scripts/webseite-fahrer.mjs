// Zeichnet den Fahrer für den Kopf der Webseite.
//
//   node scripts/webseite-fahrer.mjs
//
// Schreibt public/webseite/fahrer.svg. Haltung, Gelenkpunkte und das Rad sind die der App
// (ArtCyc/Kunstradfahrer.swift im iPhone-Projekt, Sattel-Lenker-Handstand). Nur der Körper ist
// hier eine einzige glatte Kontur: In der App liegt er blass im Hintergrund, auf der Webseite
// ist er das Hauptbild, da sieht man jede Ansatzstelle. Die Grafik in der App bleibt, wie sie ist.
//
// Koordinaten: Einheit wie in der App, Hinterachse 108/440, Radradius 48, y nach unten.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ZIEL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/webseite/fahrer.svg');
const z = n => +n.toFixed(2);

// ---- Körper --------------------------------------------------------------
// Weiche Kurve durch alle Punkte (Catmull-Rom, zentripetal, als Bézier).
function weich(pkt) {
  const n = pkt.length, d = (a, b) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
  let s = `M${z(pkt[0][0])} ${z(pkt[0][1])}`;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [pkt[(i + n - 1) % n], pkt[i], pkt[(i + 1) % n], pkt[(i + 2) % n]];
    const a = d(p0, p1), b = d(p1, p2), c = d(p2, p3);
    const c1 = [0, 1].map(k => (a * a * p2[k] - b * b * p0[k] + (2 * a * a + 3 * a * b + b * b) * p1[k]) / (3 * a * (a + b)));
    const c2 = [0, 1].map(k => (c * c * p1[k] - b * b * p3[k] + (2 * c * c + 3 * c * b + b * b) * p2[k]) / (3 * c * (c + b)));
    s += `C${z(c1[0])} ${z(c1[1])} ${z(c2[0])} ${z(c2[1])} ${z(p2[0])} ${z(p2[1])}`;
  }
  return s + 'Z';
}

// Punkte neben einer Achse: t = Weg von der Schulter zur Hand, h = halbe Breite (− = innen).
function neben(von, nach, seite) {
  const l = Math.hypot(nach[0] - von[0], nach[1] - von[1]), dx = (nach[0] - von[0]) / l, dy = (nach[1] - von[1]) / l;
  return (t, h) => [von[0] + dx * t + seite * dy * h, von[1] + dy * t - seite * dx * h];
}
const armSattel = neben([184, 250], [131, 324], -1);   // Hand am hochgezogenen Sattelheck
const armLenker = neben([200, 251], [226, 327], 1);    // Hand am unteren Griffrohr

const koerper = weich([
  // hinteres Bein, Rückseite: Zehen, Ferse, Wade, Kniekehle, Gesäß
  [167.6, -11], [165.6, -4], [164.2, 6], [164.4, 14], [166.6, 23], [166, 38], [165, 54], [166.6, 74], [168.8, 92],
  [168.8, 112], [168.6, 134], [166.8, 154], [167.4, 167], [172, 181],
  // Rücken: Taille, Schulterblatt
  [176.6, 195], [176.8, 208], [174, 224], [173, 238],
  // Arm zum Sattel, außen, Faust, innen
  armSattel(6, 10), armSattel(24, 7.6), armSattel(44, 5.8), armSattel(60, 5.5), armSattel(75, 4.4),
  armSattel(84, 5.6), armSattel(90.5, 4.4), armSattel(92.5, 0), armSattel(90.5, -4.2), armSattel(84, -5), armSattel(75, -4.1),
  armSattel(60, -4.8), armSattel(44, -4.9), armSattel(28, -6),
  // Hals
  [181, 264.6], [183.2, 269], [188, 276], [193.4, 269], [195.8, 265],
  // Arm zum Lenker, innen, Faust, außen
  armLenker(25, -5.8), armLenker(40, -5), armLenker(53, -4.9), armLenker(65, -4.2), armLenker(74, -5), armLenker(80, -4.4),
  armLenker(82.5, 0), armLenker(80, 4.6), armLenker(74, 5.6), armLenker(65, 4.5), armLenker(52, 5.6), armLenker(38, 5.9),
  armLenker(22, 7.2), armLenker(6, 8.8),
  // Brust, Bauch, Oberschenkel, Knie, Schienbein, Spann, Zehen
  [208.4, 238], [208, 225], [205, 209], [203.2, 195], [203.6, 178], [203.6, 160], [201.8, 138], [198.6, 116],
  [195, 95], [193.4, 78], [192.4, 58], [189.8, 38], [187.4, 22], [187.6, 11], [185.4, 0], [181.6, -12],
  // schmaler Spalt zwischen den Beinen
  [179.4, -11], [178, 0], [177, 12], [178.6, 30], [179.6, 56], [180.2, 86], [179, 88], [177.8, 86], [177.2, 56], [176, 30],
  [174.4, 12], [172.6, 0], [170, -10.4],
]);
// Kopf: Kinn und Gesicht zum Lenker, Scheitel nach unten.
const kopf = weich([[183.6, 268.6], [193, 269], [197.6, 274], [198.4, 280], [200.4, 284.2], [198.8, 287.6], [198.2, 293.6],
  [193.6, 299.6], [186.4, 301], [179.4, 297.2], [176.2, 289.6], [177.6, 280.6], [181.4, 274]]);

// ---- Rad (Maße aus der App) ----------------------------------------------
const R = 48, HINTEN = [108, 440], VORNE = [245, 440], LAGER = [169, 447], KLEMME = [150, 358], STEUER_O = [233, 357], STEUER_U = [238, 383];
const kreis = ([x, y], r) => `M${z(x + r)} ${y}A${z(r)} ${z(r)} 0 1 1 ${z(x - r)} ${y}A${z(r)} ${z(r)} 0 1 1 ${z(x + r)} ${y}Z`;
const zug = (a, b) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
const speichen = [HINTEN, VORNE].map(([x, y]) => Array.from({ length: 32 }, (_, i) => {
  const a = i / 32 * 2 * Math.PI, b = a + (i % 2 ? -1 : 1) * 3 * 4 * Math.PI / 32, p = (w, r) => [z(x + Math.cos(w) * R * r), z(y + Math.sin(w) * R * r)];
  return zug(p(a, .14), p(b, .87));
}).join('')).join('');
const strich = (d, breite) => `<path d="${d}" stroke-width="${breite}"/>`;

const teile = [
  strich(speichen, .85),
  strich([HINTEN, VORNE].map(n => kreis(n, R * .87) + kreis(n, R * .14)).join(''), 2.6),
  strich([HINTEN, VORNE].map(n => kreis(n, R * .955)).join(''), 4.4),
  strich(kreis(LAGER, 13) + kreis(HINTEN, 13) + 'M170.5 434.1L109.5 427.1M167.5 459.9L106.5 452.9M169 447L188 458M169 447L150 436M181 462L195 462M143 432L157 432', 3),
  strich(zug(STEUER_U, VORNE) + zug(LAGER, HINTEN) + zug(KLEMME, HINTEN) + zug(KLEMME, [146.6, 337]) + zug(STEUER_O, [230, 330]), 4.2),
  strich(zug(LAGER, STEUER_U), 9),
  strich(zug(LAGER, KLEMME) + zug(KLEMME, STEUER_O) + zug(STEUER_U, STEUER_O), 6.2),
  strich('M164 335C154 337 146 335.5 139 332.5C132 329.5 128.5 326 127 321M240 326C230 329.5 220 331 213 329C204.5 326 204.5 318.5 212.5 315.5C219 313 226 311.6 234 311', 4.6),
  `<path d="${koerper}" fill="#fff" stroke="none"/><path d="${kopf}" fill="#fff" stroke="none"/>`,
];
// Ausschnitt: links und rechts die Reifen, oben die Zehen, unten der Reifen auf dem Boden.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="59 -14 235 502" width="940" height="2008" fill="none" stroke="#fff" stroke-linecap="round" stroke-linejoin="round">${teile.join('')}</svg>\n`;
writeFileSync(ZIEL, svg);
console.log('public/webseite/fahrer.svg', Math.round(svg.length / 1024 * 10) / 10 + ' KB');
