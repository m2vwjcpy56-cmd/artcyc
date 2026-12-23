/** Übersetzungen: gleiche Schlüssel und Platzhalter in allen Sprachen, Einzahl bei 1.
 *  Aufruf: node docs/texte-test.mjs */
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pfad = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const { outputFiles } = buildSync({ entryPoints: [pfad('src/lib/i18n.jsx')], bundle: true, write: false, format: 'esm', logLevel: 'error', footer: { js: 'export { dict };' }, define: { 'process.env.NODE_ENV': '"production"' } });
const { dict, translate } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

let gut = 0, schlecht = 0;
const ist = (name, a, b = true) => { const ok = JSON.stringify(a) === JSON.stringify(b); ok ? gut++ : schlecht++; if (!ok) console.log('FALSCH', name, '\n  ist ', JSON.stringify(a), '\n  soll', JSON.stringify(b)); };
const SPRACHEN = ['de', 'en', 'fr', 'it', 'es', 'cs', 'hu', 'ja'];

const alle = Object.keys(dict.de), marken = (s) => [...new Set(String(s).match(/\{\w+\}|%[ds]/g) || [])].sort().join();
for (const l of SPRACHEN) {
  ist(`${l}: Schlüssel fehlen`, alle.filter(k => dict[l][k] == null), []);
  ist(`${l}: Schlüssel zu viel`, Object.keys(dict[l]).filter(k => dict.de[k] == null), []);
  ist(`${l}: Platzhalter`, alle.filter(k => dict[l][k] != null && marken(dict[l][k]) !== marken(dict.de[k])), []);
  ist(`${l}: sichtbares \\n`, alle.filter(k => String(dict[l][k]).includes('\\n')), []);
}

// Einzahl
ist('1 Session', translate('de', 'n.sessions', { n: 1 }), '1 Session');
ist('2 Sessions', translate('de', 'n.sessions', { n: 2 }), '2 Sessions');
ist('0 Sessions', translate('de', 'n.sessions', { n: 0 }), '0 Sessions');
ist('1 Übung', translate('de', 'n.exercises', { n: 1 }), '1 Übung');
ist('1 attempt', translate('en', 'n.attempts', { n: 1 }), '1 attempt');
ist('1 Session insgesamt', translate('de', 'training.totalSessions', { n: 1 }), '1 Session insgesamt');
ist('noch 1 Tag', translate('de', 'goal.daysLeft', { n: 1 }), 'noch 1 Tag');
ist('ohne Einzahl-Form bleibt der Text', translate('de', 'date.daysAgo', { n: 1 }), 'vor 1 Tagen');
ist('Text ohne Zahl', translate('de', 'trash.title'), 'Zuletzt gelöscht');
for (const l of SPRACHEN) for (const k of ['sessions', 'attempts', 'series', 'exercises', 'trainingDays', 'days', 'competitions', 'trainings', 'variants', 'entries']) {
  ist(`${l} n.${k}`, [1, 3].map(n => translate(l, 'n.' + k, { n })).map(s => /\{|undefined|^n\./.test(s) || !/[13]/.test(s)), [false, false]);
}

// Jeder Schlüssel, den die Ansichten fest ansprechen, hat einen Text.
for (const datei of ['src/ArtCycCoach.jsx', 'src/Rueckmeldung.jsx']) {
  const text = readFileSync(pfad(datei), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const benutzt = [...text.matchAll(/(?<![\w.$])(?:t|T)\(\s*'([a-zA-Z]+\.[\w.]*\w)'/g)].map(m => m[1]);
  ist(`${datei}: unbekannte Schlüssel`, [...new Set(benutzt)].filter(k => dict.de[k] == null), []);
}

console.log(`${gut} geprüft, ${schlecht} falsch`);
process.exit(schlecht ? 1 : 0);
