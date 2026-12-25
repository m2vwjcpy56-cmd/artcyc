/** Übersetzungen: gleiche Schlüssel und Platzhalter in allen Sprachen, Einzahl bei 1.
 *  Aufruf: node docs/texte-test.mjs */
import { buildSync } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pfad = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
const { outputFiles } = buildSync({ entryPoints: [pfad('src/lib/i18n.jsx')], bundle: true, write: false, format: 'esm', logLevel: 'error', footer: { js: 'export { dict };' }, define: { 'process.env.NODE_ENV': '"production"' } });
const { dict, translate, tJetzt, setzeTextSprache, monatKurz, monatUndJahr, datumLang } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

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

// Das Reglement heißt auf Englisch überall gleich (R3).
ist('en: „rulebook“, nie „regulation“', alle.filter(k => /regulation/i.test(dict.en[k])), []);

// Ein ganzes Programm im Training heißt „Programm fahren“, nie „Durchlauf“ oder „Trainings-Wertung“.
ist('de: kein „Durchlauf“', alle.filter(k => /durchl(a|ä)uf|trainings-?wertung/i.test(dict.de[k])), []);
// Der Weg vom Erfassen bis zur Liste trägt überall denselben Namen, und Alt und Neu stehen nicht nebeneinander.
for (const l of SPRACHEN) {
  ist(`${l}: Programm fahren heißt im Menü wie im Editor`, dict[l]['dash.addRun'], dict[l]['training.scoreRun']);
  ist(`${l}: Gefahrene Programme heißen überall gleich`, dict[l]['training.runs'], dict[l]['training.recordRun']);
}
ist('Weggefallene Texte', ['neu.goals', 'neu.draft', 'neu.offline', 'training.showAllRuns', 'dash.addPdfSub', 'dash.addRunSub', 'dash.addTrainingSub', 'dash.addTrainingTitle', 'draft.otherKept', 'log.athlete', 'log.exerciseAll', 'log.exerciseTrained', 'log.exerciseUntrained', 'log.noActiveExercises', 'log.notePlaceholder', 'pick.title', 'picker.all', 'picker.none', 'picker.noneHint', 'picker.searchRules'].filter(k => k in dict.de), []);
// Die rote Zählfläche nennt das Ergebnis aus, ein blosses „Nicht“ reicht nicht.
ist('Rote Fläche', [dict.de['log.fail'], dict.de['block.failed']], ['Nicht geklappt', 'Nicht geklappt']);
ist('Suchwort steht im Satz', translate('de', 'picker.notYours', { q: 'kehrhang' }), '„kehrhang“ ist noch nicht in deinen Übungen.');

// Ein Text mit {n} ohne Angaben stünde so auf dem Bildschirm
const quelle = readFileSync(pfad('src/ArtCycCoach.jsx'), 'utf8');
ist('Platzhalter ohne Angaben', [...quelle.matchAll(/\bt(?:Jetzt)?\('([\w.]+)'\)(?!\s*\)?\s*\.replace)/g)].map(m => m[1]).filter(k => marken(dict.de[k])), []);

// Einzahl
ist('1 Session', translate('de', 'n.sessions', { n: 1 }), '1 Session');
ist('2 Sessions', translate('de', 'n.sessions', { n: 2 }), '2 Sessions');
ist('0 Sessions', translate('de', 'n.sessions', { n: 0 }), '0 Sessions');
ist('1 Übung', translate('de', 'n.exercises', { n: 1 }), '1 Übung');
ist('1 Feedback anzeigen', [1, 2].map(n => translate('de', 'fb.showAll', { n })), ['1 Feedback anzeigen', 'Alle 2 Feedbacks anzeigen']);
ist('1 attempt', translate('en', 'n.attempts', { n: 1 }), '1 attempt');
ist('1 Session insgesamt', translate('de', 'training.totalSessions', { n: 1 }), '1 Session insgesamt');
ist('noch 1 Tag', translate('de', 'goal.daysLeft', { n: 1 }), 'noch 1 Tag');
ist('ohne Einzahl-Form bleibt der Text', translate('de', 'date.daysAgo', { n: 1 }), 'vor 1 Tagen');
ist('Text ohne Zahl', translate('de', 'trash.title'), 'Zuletzt gelöscht');
// Punkte sind im Kunstrad die Wertung: Der Abstand zum Plan heißt wie beim Trend (hu gebeugt: „-tal“).
ist('Abstand zum Plan', [1, 2].map(n => translate('de', 'goal.aheadOfPlan', { n })), ['1 %-Punkt vor Plan', '2 %-Punkte vor Plan']);
for (const l of SPRACHEN) for (const k of ['goal.aheadOfPlan', 'goal.behindPlan']) ist(`${l} ${k}`, translate(l, k, { n: 2 }).includes(translate(l, 'exercise.trendPoints')));
ist('Zeitraum und Bereich heißen verschieden', SPRACHEN.filter(l => ['scope.total', 'scope.title'].some(k => dict[l]['scope.all'] === dict[l][k])), []);
// Datum und Monat in der Sprache der App
ist('Monate kurz', ['de', 'en', 'ja'].map(l => monatKurz(10, l)), ['Okt', 'Oct', '10月']);
ist('Monat und Jahr', ['de', 'en'].map(l => monatUndJahr('2026-05', l)), ['Mai 2026', 'May 2026']);
ist('Datum lang', ['de', 'en', 'ja'].map(l => datumLang('2026-12-05', l)), ['05. Dez 2026', '5 Dec 2026', '2026年12月5日']);
setzeTextSprache('en'); ist('Helfer ohne Komponente', tJetzt('log.success'), dict.en['log.success']); setzeTextSprache('de');
for (const l of SPRACHEN) for (const k of ['sessions', 'attempts', 'series', 'exercises', 'trainingDays', 'days', 'competitions', 'variants', 'entries']) {
  ist(`${l} n.${k}`, [1, 3].map(n => translate(l, 'n.' + k, { n })).map(s => /\{|undefined|^n\./.test(s) || !/[13]/.test(s)), [false, false]);
}

// Jeder Schlüssel, den die Ansichten fest ansprechen, hat einen Text.
for (const datei of ['src/ArtCycCoach.jsx', 'src/Rueckmeldung.jsx']) {
  const text = readFileSync(pfad(datei), 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const benutzt = [...text.matchAll(/(?<![\w.$])(?:t|T)\(\s*'([a-zA-Z]+\.[\w.]*\w)'/g)].map(m => m[1]);
  ist(`${datei}: unbekannte Schlüssel`, [...new Set(benutzt)].filter(k => dict.de[k] == null), []);
}

// Kein fest eingebauter Text: Was zwischen Tags, in Beschriftungen oder Meldungen steht, läuft über t().
// Bis 23.12.2026 blieben so über 300 Stellen auf Englisch oder Japanisch deutsch.
const { parse } = await import('@babel/parser');
const traverse = ((m) => m.default.default || m.default)(await import('@babel/traverse'));
const NUR_VERWALTUNG = new Set(['AdminUserPanel', 'AdminAccountsView', 'InviteModal', 'ComingSoon', 'ExerciseStatsCard']);   // sieht nur der Admin oder niemand
const ERLAUBT = /^(ArtCyc( Coach)?|OK|KG|MB|KB|CSV|UCI|· Build|· JSON|ABC123|https:\/\/…|\/web\?gruppe=|name@verein\.de|text-\S+)$/;
// Umzug in die Tabellen und Fehlersuche in den Einstellungen: bewusst nur auf Deutsch.
const TECHNIK = /^(Daten in Cloud-Tabellen migrieren|Admin$|Account-Verwaltung für alle|Migriere…|In Cloud-Tabellen migrieren|✓ Migration erfolgreich|(Übungen|Programme|Sessions) ·$|Wettkämpfe$|✗ Fehler:|User-ID:|E-Mail:|Rolle:|Athletes \(sichtbar\):|Athlete-Coach-Links:|Eigener Athlet:|— \(kein eigener Eintrag\)|Als Coach von:)/;
const SICHTBAR = new Set(['label', 'title', 'placeholder', 'header', 'footer', 'hint', 'sub', 'aria-label', 'message', 'sublabel', 'labelOpen', 'labelClosed', 'alt', 'eyebrow', 'confirmLabel', 'subtitle', 'deltaLabel']);
const MELDUNG = /^(alert|confirm|setErr|setInfo|setImportMsg|setMsg|setError|setVorlageErr|setRecoveryLinkError)$/;
const festerText = (quelle) => {
  const funde = [], baum = parse(quelle, { sourceType: 'module', plugins: ['jsx'] }), tot = new Set();
  const wer = (p) => { let n = ''; for (let f = p.getFunctionParent(); f; f = f.getFunctionParent()) n = f.node.id?.name || (f.parent.type === 'VariableDeclarator' && f.parent.id.name) || n; return n; };
  // Alte Seiten hinter einem festen „if (previewV2) return“ zeigt niemand mehr.
  traverse(baum, { BlockStatement(p) { let weg = false; for (const x of p.node.body) { if (weg && x.type !== 'FunctionDeclaration') tot.add(x); if (x.type === 'ReturnStatement' || (x.type === 'IfStatement' && (x.test.value === true || x.test.name === 'previewV2'))) weg = true; } } });
  const melde = (p, roh) => {
    const s = roh.replace(/\s+/g, ' ').trim(), k = wer(p);
    if (!/[A-Za-zÄÖÜäöüß]{2,}/.test(s) || ERLAUBT.test(s) || NUR_VERWALTUNG.has(k) || (k === 'SettingsView' && TECHNIK.test(s)) || p.findParent(q => tot.has(q.node))) return;
    funde.push(`${p.node.loc.start.line} ${k}: ${s.slice(0, 60)}`);
  };
  const pruefe = (p, s) => {
    let q = p.parentPath, kind = p;
    while (q && ((q.isConditionalExpression() && kind.key !== 'test') || q.isLogicalExpression() || q.isBinaryExpression({ operator: '+' }))) { kind = q; q = q.parentPath; }
    if (q?.isJSXExpressionContainer()) { if (!q.parentPath.isJSXAttribute() || SICHTBAR.has(q.parent.name.name)) melde(p, s); }
    else if (q?.isCallExpression() && MELDUNG.test(q.node.callee.name || '')) melde(p, s);
    else if (q?.isObjectProperty() && kind.key === 'value' && wer(p) && ['label', 'sublabel', 'title', 'hint'].includes(q.node.key.name)) melde(p, s);
  };
  traverse(baum, {
    JSXText(p) { melde(p, p.node.value); },
    // Umschalter: options={[['ring', 'Ring'], …]}
    ArrayExpression(p) { const [a, b] = p.node.elements; if (p.parentPath.isArrayExpression() && p.findParent(q => q.isJSXAttribute()) && a?.type === 'StringLiteral' && b?.type === 'StringLiteral') melde(p, b.value); },
    StringLiteral(p) { if (!p.parentPath.isJSXAttribute()) pruefe(p, p.node.value); else if (SICHTBAR.has(p.parent.name.name)) melde(p, p.node.value); },
    TemplateLiteral(p) { pruefe(p, p.node.quasis.map(x => x.value.cooked).join('…')); },
  });
  return funde;
};
for (const datei of ['src/ArtCycCoach.jsx', 'src/Rueckmeldung.jsx', 'src/ui/primitives.jsx', 'src/ui/RechtsLinks.jsx', 'src/Aushang.jsx', 'src/QrCode.jsx']) ist(`${datei}: fest eingebauter Text`, festerText(readFileSync(pfad(datei), 'utf8')), []);

console.log(`${gut} geprüft, ${schlecht} falsch`);
process.exit(schlecht ? 1 : 0);
