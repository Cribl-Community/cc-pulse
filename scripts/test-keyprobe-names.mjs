// Spec 088 F1: names part in listenQuery, splitListenRows names, sourceKeys names join.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } };
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-kpn.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/keyProbe.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const P = await import(out);

ok(P.NAMES_SORT_MAX === 9000, 'NAMES_SORT_MAX');
const a = P.listenQuery('ds', 1, 2, true);
const b = P.listenQuery('ds', 1, 2, false);
ok(a.includes('part="names"') && a.includes('sort by events desc') && a.includes('dedup num_duplicates=3 by worker_group, input, rule'), 'sorted query');
ok(b.includes('dedup num_duplicates=3 by worker_group, input, rule') && !b.includes('sort by'), 'unsorted query');
ok(a.indexOf('sort by') < a.indexOf('dedup'), 'sort before dedup');
ok(!P.namesPart('ds', 1, 2, false).includes('sort'), 'namesPart unsorted');

// R1: the names part can be left out, and is left out wherever nobody reads it (T0-1 not run on the org yet).
const off = P.listenQuery('ds', 1, 2, true, false);
ok(!off.includes('part="names"') && !off.includes('dedup') && !/\bsort\b/.test(off) && off.includes('part="probe"') && off.includes('part="totals"'),
  'listenQuery(…, withNames = false): probe and totals only, no names part, no dedup, no sort');
ok(P.listenQuery('ds', 1, 2) === a, 'listenQuery default still has the sorted names part');
ok(P.NAMES_ON_TIMER === false, 'NAMES_ON_TIMER stays false until T0-1 passes (t0.md results are empty)');
ok(P.readNames({ manual: false, first: true, failed: false }) === true, 'readNames: the first read asks for names');
ok(P.readNames({ manual: false, first: false, failed: false }) === false, 'readNames: the 60 s timer skips names (D1 fallback)');
ok(P.readNames({ manual: true, first: false, failed: false }) === true, 'readNames: a manual Refresh asks for names');
ok(P.readNames({ manual: false, first: true, failed: true }) === false, 'readNames: after Search rejected names, the timer does not retry');
ok(P.readNames({ manual: true, first: true, failed: true }) === true, 'readNames: after a rejection, a manual Refresh tries again');
ok(P.readNames({ manual: false, first: false, failed: false }, true) === true, 'readNames: with T0-1 passed, the timer reads names');
const { readFileSync } = await import('node:fs');
const listenSrc = readFileSync(join(root, 'src/components/SetupListen.tsx'), 'utf8');
const lcalls = listenSrc.match(/listenQuery\([^)]*\)/g) ?? [];
ok(lcalls.length === 1 && /,\s*false\s*\)$/.test(lcalls[0]), `SetupListen drops names, so its refresh asks for none (got ${lcalls.join(' ')})`);
const keysSrc = readFileSync(join(root, 'src/components/SetupKeys.tsx'), 'utf8');
const refresh = (keysSrc.match(/const refresh\s*=\s*async[\s\S]*?const refreshRef/) ?? [''])[0];
ok(/readNames\(\{\s*manual/.test(refresh) && /listenQuery\(settings\.dataset,[^)]*withNames\)/.test(refresh), 'SetupKeys refresh asks readNames whether this read has the names part');
ok(/if \(!withNames\) throw e;/.test(refresh) && (refresh.match(/runSearch\(/g) ?? []).length === 1, 'a rejected names part retries the same job without it (one runSearch call)');
ok(/onClick=\{\(\) => \{ void refresh\(true\); \}\}>Refresh<\/Button>/.test(keysSrc), 'the Refresh button is a manual read');

const raw = [
  { part: 'totals', worker_group: 'g', input: 'i', events: '100', slots: '3', asset_src: 'host' },
  { part: 'probe', worker_group: 'g', input: 'i', rule: 'host', senders: '2', events: '100', sender_slots: '6', port_values: '0', ip_values: '0' },
  { part: 'names', worker_group: 'g', input: 'i', rule: 'host', key_value: 'a', events: '10' },
  { part: 'names', worker_group: 'g', input: 'i', rule: 'host', key_value: 'b', events: '90' },
  { part: 'names', worker_group: 'x', input: 'i', rule: 'host', key_value: 'z', events: '5' },
];
const sp = P.splitListenRows(raw);
ok(sp.names.length === 3 && sp.names[1].events === 90 && sp.rows.length === 1 && sp.totals.length === 1, 'split');
const sk = P.sourceKeys(sp.rows, sp.totals, {}, sp.names, false);
const o = sk[0].options.find((x) => x.rule === 'host');
ok(JSON.stringify(o.names) === JSON.stringify([{ value: 'b', events: 90 }, { value: 'a', events: 10 }]) && o.namesTop === false, 'join');
const sk2 = P.sourceKeys(sp.rows, sp.totals, {});
ok(sk2[0].options.every((x) => Array.isArray(x.names) && x.names.length === 0 && x.namesTop === true), 'no names');
if (fail) process.exit(1);
console.log('ok');
