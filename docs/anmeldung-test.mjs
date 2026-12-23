// node docs/anmeldung-test.mjs — Abmelden: nur dieses Gerät, und auch ohne Netz.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const pfad = (p) => fileURLToPath(new URL('../' + p, import.meta.url));
let gut = 0, n = 0; const t = (name, w) => { n++; if (w) gut++; else console.log('FALSCH', name); };

// Der Browser, soweit supabase.js ihn beim Laden braucht, und ein Supabase, das nur mitschreibt.
const speicher = new Map();
globalThis.localStorage = { getItem: k => speicher.get(k) ?? null, setItem: (k, v) => speicher.set(k, String(v)), removeItem: k => speicher.delete(k) };
globalThis.sessionStorage = globalThis.localStorage;
globalThis.window = { location: new URL('https://beispiel.test/web'), history: { replaceState() {} }, addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const rufe = []; let antwort = async () => ({ error: null });
globalThis.__auth = {
  getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({}),
  signOut: (...a) => { rufe.push(a); return antwort(); },
};
const { outputFiles } = await build({ entryPoints: [pfad('src/lib/supabase.js')], bundle: true, write: false, format: 'esm', logLevel: 'error',
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env': '{}' },
  plugins: [{ name: 'ersatz', setup(b) {
    b.onResolve({ filter: /^@supabase\/supabase-js$/ }, () => ({ path: 'ersatz', namespace: 'ersatz' }));
    b.onLoad({ filter: /.*/, namespace: 'ersatz' }, () => ({ contents: 'export const createClient = () => ({ auth: globalThis.__auth });' }));
  } }] });
const { abmelden } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

const KEY = 'sb-cpxsfctijcsezkspjlxy-auth-token';
speicher.set(KEY, '{}');
t('mit Netz: sauber abgemeldet', await abmelden() === true);
// Ohne „local“ meldet Supabase die Person auf allen Geräten ab.
t('nur dieses Gerät', rufe.length === 1 && rufe[0][0]?.scope === 'local');
antwort = async () => { throw new TypeError('Failed to fetch'); };
t('Fehler: Seite neu laden', await abmelden() === false);
t('Fehler: die Anmeldung ist trotzdem weg', !speicher.has(KEY));
t('auch dann nur dieses Gerät', rufe.at(-1)[0]?.scope === 'local');
speicher.set(KEY, '{}'); navigator.onLine = false; rufe.length = 0;
t('ohne Netz: Seite neu laden', await abmelden() === false);
t('ohne Netz: die Anmeldung ist weg', !speicher.has(KEY) && rufe.length === 0);
console.log(`${gut}/${n} bestanden`);
process.exit(gut === n ? 0 : 1);
