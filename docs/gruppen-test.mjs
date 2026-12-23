// node docs/gruppen-test.mjs — welche Gruppen sind meine, und was ist der jüngste Tag? Ohne Browser.
import { meineGruppen, juengsterTag } from '../src/lib/gruppen.js';
let ok = 0, n = 0; const t = (name, a, b) => { n++; if (JSON.stringify(a) === JSON.stringify(b)) ok++; else console.log('FALSCH', name, JSON.stringify(a), 'statt', JSON.stringify(b)); };

const G = [{ id: 'g1', created_by: 'ich' }, { id: 'g2', created_by: 'x' }, { id: 'g3', created_by: 'x' }, { id: 'g4', created_by: 'x' }];
const M = [{ group_id: 'g2', user_id: 'ich', athlete_id: null }, { group_id: 'g3', user_id: null, athlete_id: 'a1' }, { group_id: 'g4', user_id: 'x', athlete_id: 'a2' }];
const P = [{ id: 'a1', auth_user_id: 'ich' }, { id: 'a2', auth_user_id: null }];
const ids = (...a) => meineGruppen(...a).map(g => g.id);
t('gegründet, Mitglied mit Konto, Mitglied über mein Profil', ids(G, M, 'ich', P), ['g1', 'g2', 'g3']);
t('ein fremdes Profil, das ich nur betreue, zählt nicht', ids(G, M, 'ich', [{ id: 'a2', auth_user_id: null }]), ['g1', 'g2']);
t('Admin ohne Mitgliedschaft: keine', ids(G, [], 'admin', []), []);
t('ohne Konto (Demo): alle', ids(G, M, null), ['g1', 'g2', 'g3', 'g4']);
t('nichts geladen', [meineGruppen(null, null, 'ich'), meineGruppen(undefined, undefined, null)], [[], []]);

const tag = (f) => f.given_on || (f.created_at || '').slice(0, 10);
t('zuletzt: der ohne Datum steht vorn, ist aber älter', juengsterTag([{ created_at: '2026-11-02T10:00:00Z' }, { given_on: '2026-12-20' }, { given_on: '2026-12-01' }], tag), '2026-12-20');
t('zuletzt: leer', [juengsterTag([], tag), juengsterTag([{}], tag), juengsterTag(null, tag)], [null, null, null]);
console.log(ok + '/' + n + ' bestanden'); process.exit(ok === n ? 0 : 1);
