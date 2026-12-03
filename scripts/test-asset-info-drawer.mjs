// Spec 070 F8: Display name on the asset drawer (src/components/AssetInfoDrawer.tsx).
// Run: node scripts/test-asset-info-drawer.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-asset-drawer-'));
const drawer = readFileSync(new URL('../src/components/AssetInfoDrawer.tsx', import.meta.url), 'utf8');
const snip = (needle) => {
  const i = drawer.indexOf(needle);
  return i >= 0 ? drawer.slice(i, i + 4500) : '';
};

let fail = 0;
const ok = (c, m) => { console.log(`${c ? 'ok' : 'FAIL'} ${m}`); if (!c) fail++; };

ok(/label="Display name"/.test(drawer) && /f\.name/.test(drawer), 'Display name TextField bound to AssetInfo.name');
ok(/label="Criticality"/.test(drawer.slice(0, drawer.indexOf('Contact / on-call'))) && /label="Owning team"/.test(drawer),
  'Display name placed with criticality and owning team');
ok(/nameConflict\(/.test(drawer), 'drawer calls nameConflict before save');
ok(/nameConflict\(inventory, seen, asset/.test(drawer), 'nameConflict uses fleet seen list');
ok(/Display names are limited to 80 characters/.test(drawer) && /MAX_DISPLAY_NAME/.test(drawer), 'refuses names longer than 80');
ok(/nameErr/.test(drawer) && !/applySave\([\s\S]*nameConflict/.test(snip('async function applySave')),
  'conflict/length validation blocks save via nameErr');

ok(/nameChanged/.test(drawer) && /if \(!demo && nameChanged\(\)\)/.test(drawer) && /setPending\(f\)/.test(drawer),
  'live save with a changed name waits for overwrite modal');
ok(/if \(demo\)/.test(snip('async function applySave')) && !/saveAssetInfo/.test(snip('async function applySave').split('} else {')[0] ?? ''),
  'demo updates inventory in memory without saveAssetInfo');
ok(/saveAssetInfo/.test(drawer), 'live path uses saveAssetInfo');

ok(/pulse_names\.csv and pulse_assets\.csv/.test(drawer), 'lookup failure alert and modal name both lookups');
ok(/Sender info · \$\{asset\}/.test(drawer), 'drawer title stays the received name');

const demoSave = snip('if (demo)');
ok(/delete cleaned\.name/.test(demoSave) && /if \(!n\) delete cleaned\.name/.test(demoSave),
  'demo save drops trimmed empty display name only');

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const out = join(tmp, 'inventory.mjs');
await build({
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
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '/app-ui/x' };
globalThis.fetch = async () => new Response('', { status: 200 });
const cleared = await I.saveAssetInfo(
  { host: { name: 'Paris DC', team: 'net', criticality: 2, contact: '#oncall' } },
  'host',
  { team: 'net', criticality: 2, contact: '#oncall', name: '   ' },
);
ok(cleared.inv.host.name === undefined, 'clearing display name removes name from saved info');
ok(cleared.inv.host.team === 'net' && cleared.inv.host.criticality === 2 && cleared.inv.host.contact === '#oncall',
  'clearing display name keeps other asset fields');

rmSync(tmp, { recursive: true, force: true });
process.exit(fail ? 1 : 0);