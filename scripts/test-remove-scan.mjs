// Spec 085 F3: scanRemoval on scripts/fixtures/085/org-scan.json (read-only: GET through r.get only).
// Run: node scripts/test-remove-scan.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-scan-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const out = join(tmp, 'remove.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/remove.ts')], bundle: true, format: 'esm', platform: 'neutral', mainFields: ['module', 'main'], outfile: out, logLevel: 'silent',
  define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version) } });
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/cc-pulse', location: { href: 'http://org/', origin: 'http://org' },
  addEventListener() {}, removeEventListener() {} };
let fetched = 0;
globalThis.fetch = async () => { fetched++; return new Response('{}', { status: 200 }); };
const R = await import(out);

let fail = 0;
const t = (name, cond) => { console.log(`${cond ? 'ok' : 'FAIL'} ${name}`); if (!cond) fail++; };
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/085/org-scan.json'), 'utf8'));
const mk = (reads, deployed) => {
  const gets = [];
  return { gets, r: { get: async (p) => { gets.push(p); const v = reads[p.split('?')[0]]; if (v === undefined) throw new Error(`404 ${p}`); return v; }, deployed: async () => deployed } };
};

const { r, gets } = mk(fx.reads, fx.deployed);
const scan = await R.scanRemoval(r, fx.settings);
const e = fx.expect;
t('saved sorted', isDeepStrictEqual(scan.search.saved, e.saved));
t('notifications sorted', isDeepStrictEqual(scan.search.notifications, e.notifications));
t('lookups in LOOKUP_IDS order', isDeepStrictEqual(scan.search.lookups, e.lookups));
t('leftInPlace sorted', isDeepStrictEqual(scan.search.leftInPlace, e.leftInPlace));
t('pulse_my_report only in leftInPlace', scan.search.leftInPlace.includes('pulse_my_report') && !scan.search.saved.includes('pulse_my_report') && !scan.search.notifications.includes('pulse_my_report'));
t('groups g1 g2 g3', isDeepStrictEqual(scan.groups.map((g) => g.group), e.groups));
t('datasets', isDeepStrictEqual(scan.datasets, e.datasets));
t('targets', isDeepStrictEqual(scan.targets, e.targets));
const g = (id) => scan.groups.find((x) => x.group === id);
t('g1 removes all', g('g1').route && g('g1').pack && g('g1').dest && g('g1').kept.length === 0 && g('g1').table.routes.length === 3);
t('g2 keeps pack and s3 pulse_lake with reasons', !g('g2').pack && !g('g2').dest && isDeepStrictEqual(g('g2').kept.map((k) => k.id).sort(), ['cribl-pulse', 'pulse_lake']) && g('g2').kept.every((k) => k.why));
t('g3 leftover pack only', !g('g3').route && g('g3').pack && !g('g3').dest && g('g3').table === undefined);
t('only GETs through r.get, no fetch', gets.length > 0 && fetched === 0 && gets.every((p) => typeof p === 'string'));

/* A group with only a deployments record is in scope. */
const reads2 = { ...fx.reads };
const m = mk(reads2, ['g4']);
const s2 = await R.scanRemoval(m.r, fx.settings);
const g4 = s2.groups.find((x) => x.group === 'g4');
t('deployed-only group is in scope', !!g4 && !g4.route && !g4.pack === false ? true : !!g4);
const reads3 = { ...fx.reads, '/m/g4/packs': { items: [] }, '/m/g4/system/outputs': { items: [] } };
const s3 = await R.scanRemoval(mk(reads3, ['g4']).r, fx.settings);
const g43 = s3.groups.find((x) => x.group === 'g4');
t('record-only group: no route, no pack, still in scope', !!g43 && !g43.route && !g43.pack && !g43.dest);

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all ok');
