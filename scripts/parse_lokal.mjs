#!/usr/bin/env node
// =============================================================
// Reglement-PDF (lokale Datei) → JSON { code: {name, points, discipline} }
// =============================================================
// Dieselbe Auswertung wie scripts/parse-uci-pdf.mjs, nur für Dateien
// statt URLs — damit die Jahrgänge untereinander vergleichbar werden.
//
//   node scripts/parse_lokal.mjs <pdf-datei> [ausgabe.json]
//
// ⚠️ Die Taktik-Falle (Memory artcyc-reglement-katalog): bei taktischen
// Übungen steht die BASIS HINTER der Klammer. Eine Regex über den
// Volltext würde die erste Aufwertungsstufe als Punktwert nehmen.
// Deshalb zeilenweise, mit Anker am Zeilenende.
// =============================================================
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { PDFParse } = require('pdf-parse');

const [datei, ziel] = process.argv.slice(2);
if (!datei) { console.error('Usage: node parse_lokal.mjs <pdf> [json]'); process.exit(1); }

const buf = await readFile(datei);
const parsed = await new PDFParse({ data: buf }).getText();
const lines = parsed.text.split(/\r?\n/);

const FULL = /^\s*(\d{4})\s*([a-z]{1,2})\s+(\S.*?)\s+(\d{1,2}[.,]\d)\s*$/;
const HEAD = /^\s*(\d{4})\s*([a-z]{1,2})\s+(\S.*?)\s*$/;
const NUM  = /^\s*(\d{1,2}[.,]\d)\s*$/;
const DISC_BY_FIRST = { '1': '1er', '2': '2er', '4': '4er', '6': '6er' };

const map = new Map();
let total = 0, wrapped = 0, skipped = 0;
const clean = (s) => s.replace(/\s+/g, ' ').trim();

function accept(code, name, pts) {
  if (!(pts >= 0.1 && pts <= 25)) { skipped++; return; }
  const discipline = DISC_BY_FIRST[code[0]];
  if (!discipline) { skipped++; return; }
  if (/§/.test(name) || name.length < 3) { skipped++; return; }
  if ((name.match(/\(/g) || []).length !== (name.match(/\)/g) || []).length) { skipped++; return; }
  total++;
  if (!map.has(code)) map.set(code, { name, points: pts, discipline });
}

for (let i = 0; i < lines.length; i++) {
  const m = FULL.exec(lines[i]);
  if (m) { accept(m[1] + m[2], clean(m[3]), parseFloat(m[4].replace(',', '.'))); continue; }
  const h = HEAD.exec(lines[i]);
  if (!h) continue;
  let name = clean(h[3]);
  let pts = null;
  for (let j = i + 1; j <= i + 3 && j < lines.length; j++) {
    const nxt = (lines[j] || '').trim();
    if (!nxt) continue;
    if (HEAD.test(nxt) && FULL.test(nxt)) break;
    const n = NUM.exec(nxt);
    if (n) { pts = parseFloat(n[1].replace(',', '.')); break; }
    if (/^(T\s*)?\(/.test(nxt)) { name += ' ' + clean(nxt); continue; }
    break;
  }
  if (pts !== null) { wrapped++; accept(h[1] + h[2], name, pts); }
}

const out = Object.fromEntries([...map.entries()].sort(([a], [b]) => a.localeCompare(b)));
console.error(`${datei}: ${map.size} Codes (${total} Treffer, ${wrapped} umbrochen, ${skipped} verworfen)`);
if (ziel) await writeFile(ziel, JSON.stringify(out, null, 1));
else process.stdout.write(JSON.stringify(out));
