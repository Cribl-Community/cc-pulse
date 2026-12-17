// Spec 083: a rollup-mode pulse_state on Every hour reads <ds>_15m, on Every 6 hours <ds>_1h. The snapshot
// verdict, the cost filter and the diag keep set accept every rollup, not only spec 026's _5m.
// Run: node scripts/test-snapshot-rollups.mjs   (also run by `npm test`)
import * as esbuild from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-snr-'));
const load = async (p, t) => {
  await esbuild.build({ entryPoints: [join(root, p)], bundle: true, format: 'esm', platform: 'neutral', outfile: join(tmp, `${t}.mjs`), logLevel: 'silent',
    define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false', __APP_ID__: '"cc-pulse"', __APP_VERSION__: '"0"' } });
  return import(join(tmp, `${t}.mjs`));
};
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/x', location: { href: 'http://org/' }, addEventListener() {}, removeEventListener() {} };
const Sn = await load('src/lib/snapshot.ts', 'sn');
const St = await load('src/lib/settings.ts', 'st');
const K = await load('src/lib/kql.ts', 'k');
const Cost = await load('src/lib/searchCost.ts', 'cost');

let fail = 0;
const t = (msg, fn) => { let r; try { r = fn(); } catch (e) { r = `threw ${e.message}`; } if (r !== true) { fail++; console.log(`FAIL ${msg}`, r === false ? '' : r); } };
const DS = 'pulse_metrics';
const stateOf = (load) => K.savedSearches(St.normalizeSettings({ searchLoad: load, rollup: 'auto' })).find((d) => d.id === 'pulse_state');
const rows = [{ computed_at: 1000 }];
const verdict = (q, rollupOk) => Sn.snapshotVerdict({ saved: { query: q, schedule: { enabled: true } }, dataset: DS, rows, nowS: 1100, rollupOk });

for (const [load, sfx] of [['fast', '_5m'], ['hourly', '_15m'], ['sixhourly', '_1h']]) {
  const q = stateOf(load)?.query ?? '';
  t(`${load} pulse_state reads ${DS}${sfx}`, () => q.includes(`dataset="${DS}${sfx}"`));
  t(`${load}: readsRollup`, () => Sn.readsRollup(q, DS) === true);
  t(`${load}: rollup ok → the snapshot is used`, () => verdict(q, true).use === true || verdict(q, true));
  t(`${load}: rollup not ok → reason rollup, not other-dataset`, () => verdict(q, false).reason === 'rollup' || verdict(q, false));
  t(`${load}: a job on the rollup is a Pulse job`, () => Cost.isPulseJob({ query: `dataset="${DS}${sfx}" | limit 1` }, DS) === true);
}
t('another dataset is still other-dataset', () => verdict(`dataset="other_1h" | union (dataset="${DS}") | extend computed_at = now()`, true).reason === 'other-dataset');
t('an unknown suffix is not a rollup', () => Sn.readsRollup(`dataset="${DS}_2h" | union (dataset="${DS}")`, DS) === false);

if (fail) { console.log(`${fail} failed`); process.exit(1); }
console.log('snapshot rollups ok');
