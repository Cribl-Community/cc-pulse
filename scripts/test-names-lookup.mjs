// Spec 070 F1: pulse_names.csv — namesTable, publishNames, saveAssetInfo republish (src/lib/inventory.ts).
// Run: node scripts/test-names-lookup.mjs   (also run by npm test via scripts/test-identity.mjs)
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-names-'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const esbuild = await import('esbuild');
const out = join(tmp, 'inventory.mjs');
await esbuild.build({
  entryPoints: [join(root, 'src/lib/inventory.ts')],
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  outfile: out,
  logLevel: 'silent',
  define: {
    'import.meta.env.BASE_URL': '"/"',
    'import.meta.env.DEV': 'false',
    __APP_ID__: JSON.stringify(pkg.name),
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
});
const I = await import(out);

let fail = 0;
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ok = (cond, msg) => {
  console.log(`${cond ? '✔' : '✘'} ${msg}`);
  if (!cond) fail++;
};

const sample = { 'b-host': { name: 'B name' }, '10.1.2.3': { name: 'fw-paris-01', team: 'net' }, 'c-host': { team: 'x' } };
const nt = I.namesTable(sample);
ok(eq(nt.header, ['asset', 'display_name']), 'namesTable header');
ok(eq(nt.rows, [['__example__', 'template'], ['10.1.2.3', 'fw-paris-01'], ['b-host', 'B name']]), 'namesTable rows sorted');

const it = I.inventoryTable({ 'only-named': { name: 'x' }, team1: { team: 't' } });
ok(eq(it.header, ['asset', 'criticality', 'team', 'contact', 'environment', 'cluster', 'cluster_min', 'display_name']), 'pulse_assets header ends in display_name');
ok(it.rows.some((r) => r[0] === 'only-named' && r[r.length - 1] === 'x'), 'name-only asset has a pulse_assets row with its name');

const len80 = 'n'.repeat(80);
const len81 = 'n'.repeat(81);
const edge = I.namesTable({ a: { name: len80 }, b: { name: len81 }, c: { name: '   ' }, d: { name: '  trim me  ' } });
ok(edge.rows.some((r) => r[0] === 'a' && r[1] === len80), '80-character name is kept');
ok(!edge.rows.some((r) => r[0] === 'b'), '81-character name omitted');
ok(!edge.rows.some((r) => r[0] === 'c'), 'whitespace-only name omitted');
ok(edge.rows.some((r) => r[0] === 'd' && r[1] === 'trim me'), 'name trimmed in table');

const rules = [{ id: 'r1', match: '.*', set: { team: 'from-rule', criticality: 2 } }];
const eff = I.effectiveInfo({ host: { name: 'My Label', team: 'mine' } }, rules, 'host');
ok(eff.name === 'My Label' && eff.team === 'mine', 'effectiveInfo keeps explicit name; rules do not clear it');

globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '/app-ui/x' };
const lookups = [];
globalThis.fetch = async (url, init = {}) => {
  const method = (init.method ?? 'GET').toUpperCase();
  const path = String(url);
  if (path.includes('/kvstore/inventory') && method === 'PUT') return new Response('', { status: 200 });
  if (path.includes('/system/lookups?filename=') && method === 'PUT') {
    lookups.push({ file: path.split('filename=')[1], body: init.body });
    return new Response('', { status: 200 });
  }
  if (path.includes('/system/lookups?filename=') && method === 'GET') return new Response(JSON.stringify({ filename: 'x' }), { status: 200 });
  if (path.includes('/kvstore/') && method === 'GET') return new Response('not found', { status: 404 });
  return new Response('{}', { status: 200 });
};

const csv = await I.publishNames({ z: { name: 'Zed' } });
ok(csv.startsWith('asset,display_name\n"__example__","template"'), 'publishNames returns CSV with header and template row');
ok(lookups.some((l) => l.file === 'pulse_names.csv'), 'publishNames uploads pulse_names.csv');

lookups.length = 0;
const saved = await I.saveAssetInfo({}, 'host', { name: '  saved  ', team: 't' });
ok(saved.inv.host.name === 'saved', 'saveAssetInfo trims stored name');
ok(!saved.lookupError, 'saveAssetInfo no lookup error');
ok(lookups.some((l) => l.file === 'pulse_assets.csv') && lookups.some((l) => l.file === 'pulse_names.csv'), 'saveAssetInfo publishes both lookups');

process.exit(fail ? 1 : 0);