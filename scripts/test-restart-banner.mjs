// Spec 083 F11: the restart banner, the Sender volume caption and the demo accuracy group.
// Run: node scripts/test-restart-banner.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
let fail = 0;
const t = (msg, ok) => { if (ok !== true) { fail++; console.log('FAIL ' + msg); } else console.log('ok ' + msg); };

const banner = read('src/components/RestartBanner.tsx');
t("banner text contains restarts Pulse's count", /restarts Pulse's count/.test(banner));
for (const p of ['Overview', 'Assets', 'Incidents']) {
  const s = read(`src/pages/${p}.tsx`);
  t(`${p}.tsx imports and renders the banner`, /import \{ RestartBanner \}/.test(s) && /<RestartBanner \/>/.test(s));
}
t('the banner uses restartEnd', /restartEnd\(settings\.periodSince/.test(banner) && /return null/.test(banner));

// restartEnd, from the real source with the React parts stubbed out.
const tmp = mkdtempSync(join(tmpdir(), 'pulse-banner-'));
writeFileSync(join(tmp, 'entry.ts'), `export { restartEnd } from ${JSON.stringify(join(root, 'src/lib/accuracy.ts'))};`);
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(tmp, 'entry.ts'), '--bundle', '--format=esm', '--platform=neutral', 
  `--outfile=${join(tmp, 'b.mjs')}`, '--log-level=error'], { stdio: 'pipe' });
const { restartEnd } =await import(join(tmp, 'b.mjs'));
const NOW = 1_800_000_000_000, S = NOW / 1000;
t('no periodSince: no banner', restartEnd(undefined, NOW) === undefined);
t('1 h old: banner, ends 24 h after the switch', restartEnd(S - 3600, NOW) === (S - 3600 + 86400) * 1000);
t('25 h old: no banner', restartEnd(S - 25 * 3600, NOW) === undefined);

const asset = read('src/pages/Asset.tsx');
t('Asset.tsx: counted every 15 minutes (900) and every hour (3600)',
  /period === 900 \? ' · counted every 15 minutes' : period === 3600 \? ' · counted every hour'/.test(asset));

const demo = read('src/lib/demo.ts');
t('demo settings set a group to 3600 (To the hour)', /accuracy: \{ 'prod-eu': 3600 \}/.test(demo));

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('all passed');
