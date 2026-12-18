// Spec 086 review R1: on the live Setup rows, "Watches every source except N on QuickConnect" (D4) shows only
// while the group watches every source (All). A group on Pick reads "x of y", whether it has no deployment
// record or an earlier all-sources one. A browser pass over the real Setup with the API faked, as in
// test-setup-live-drawer.mjs. Run: node scripts/test-setup-live-quickconnect-row.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

ok(/const everyExcept = c\.mode === 'all' \? everyExceptText\(g\.qcEnabled\) : undefined;/.test(src), 'source: the live every-except text shows whenever the group is set to All (review fix: also after a Pick record)');

const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) { process.exit(fail ? 1 : 0); }

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-live-qc-row-'));
const entry = join(dir, 'entry.tsx');
const out = join(dir, 'app.js');
writeFileSync(entry, `
import { createElement as h, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Setup } from ${JSON.stringify(join(root, 'src/pages/Setup.tsx'))};
createRoot(document.getElementById('root')).render(
  h(MemoryRouter, null, h(Suspense, { fallback: 'loading' }, h(Setup))));
`);

const API = `
const bag = () => globalThis.__API;
export function listGroups() { return Promise.resolve(bag().groups); }
export function listPacks(g) { return Promise.resolve(bag().packs[g] || []); }
export function listInputs(g) { return Promise.resolve(bag().inputs[g] || []); }
export function kvGet(k, d) { return Promise.resolve(Object.prototype.hasOwnProperty.call(bag().kv, k) ? bag().kv[k] : d); }
export function kvPut() { return Promise.resolve(); }
export function listPackInputs() { return Promise.resolve([]); }
export function listPackRoutes() { return Promise.resolve([]); }
export function api() { return Promise.resolve({ items: [{ version: '4.19.0' }] }); }
`;
const STATE = `export function usePulse() { return globalThis.__PULSE; }`;

await build({
  entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', outfile: out, logLevel: 'error', jsx: 'automatic',
  loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.woff': 'empty', '.woff2': 'empty', '.ttf': 'empty' },
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  },
  plugins: [{
    name: 'fakes',
    setup(b) {
      b.onResolve({ filter: /\/Alerts$/ }, (args) => (args.importer.endsWith('Setup.tsx') ? { path: 'Alerts', namespace: 'alerts-stub' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'alerts-stub' }, () => ({ loader: 'js', contents: 'export function Alerts() { return null; }' }));
      b.onResolve({ filter: /\/api$/ }, (args) => (args.importer.endsWith('Setup.tsx') ? { path: 'api', namespace: 'fake' } : undefined));
      b.onResolve({ filter: /\/state$/ }, (args) => (args.importer.endsWith('Setup.tsx') ? { path: 'state', namespace: 'fake' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (args) => ({ loader: 'js', resolveDir: root, contents: args.path === 'api' ? API : STATE }));
    },
  }],
});

const DS = 'pulse_metrics_pq';
const rec = (group, inputs) => ({ group, inputs, filter: '', at: '2026-11-01T00:00:00Z', pack: '1.6.0', dataset: DS, destination: 'pulse_lake_pq' });
// Three sources per group: two on Routes, one on QuickConnect (sendToRoutes: false), so "x of 2".
const three = () => [
  { id: 'a', type: 'syslog' }, { id: 'b', type: 'tcp' },
  { id: 'qc', type: 'http', sendToRoutes: false, connections: [{ output: 's3_archive' }] },
];
const fixture = {
  groups: [{ id: 'newg', workerCount: 1 }, { id: 'allg', workerCount: 1 }],
  packs: { newg: [], allg: [{ id: 'cribl-pulse', version: '1.6.0' }] },
  inputs: { newg: three(), allg: three() },
  // newg has no deployment record; allg had an earlier all-sources deploy.
  kv: { 'deployments/allg': rec('allg', []) },
};
const pulse = {
  settings: {
    dataset: DS, destination: 'pulse_lake_pq', routeFilter: 'true', rollup: 'off', refresh: '5m',
    notify: { targets: [], email: '', routes: [] },
    learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 },
  },
  fleet: [],
};
writeFileSync(join(dir, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>
<script>window.CRIBL_BASE_PATH = '/app-ui/pulse'; globalThis.__API = ${JSON.stringify(fixture)}; globalThis.__PULSE = ${JSON.stringify(pulse)}; globalThis.__PULSE.refresh = () => Promise.resolve();</script>
<script src="app.js"></script></body></html>`);

const EXCEPT = 'Watches every source except 1 on QuickConnect';
const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`file://${join(dir, 'index.html')}`);
  const rowOf = (id) => page.getByRole('row').filter({ has: page.getByText(id, { exact: true }) });
  await rowOf('allg').first().waitFor({ timeout: 15000 });
  const rowText = async (id) => (await rowOf(id).first().innerText()).replace(/\s+/g, ' ');
  const group = (id) => page.locator(`[aria-label="Sources to watch on ${id}"]`);
  const rowMode = async (id) => (await group(id).locator('[aria-checked="true"], [aria-pressed="true"]').innerText()).trim();
  const dialog = (id) => page.getByRole('dialog', { name: `Sources on ${id}` });

  // On All, both groups say what All skips.
  ok(await rowMode('newg') === 'All' && (await rowText('newg')).includes(EXCEPT), `no record, All: every-except (${await rowText('newg')})`);
  ok(await rowMode('allg') === 'All' && (await rowText('allg')).includes(EXCEPT), `all-sources record, All: every-except (${await rowText('allg')})`);

  // No record: Pick, keep both Routes sources ticked, Apply -> "2 of 2", not every-except.
  await group('newg').getByText('Pick', { exact: true }).click();
  const dn = dialog('newg');
  await dn.waitFor({ timeout: 5000 });
  await dn.getByRole('button', { name: 'Apply', exact: true }).click();
  await dn.waitFor({ state: 'detached', timeout: 5000 });
  const tn = await rowText('newg');
  ok(await rowMode('newg') === 'Pick' && tn.includes('2 of 2') && !tn.includes(EXCEPT), `no record, Pick 2: reads "2 of 2" (${tn})`);

  // Earlier all-sources deploy: Pick, untick one, Apply -> "1 of 2", not every-except.
  await group('allg').getByText('Pick', { exact: true }).click();
  const da = dialog('allg');
  await da.waitFor({ timeout: 5000 });
  await da.getByRole('checkbox', { name: /^tcp:b ·/ }).click({ force: true });
  await da.getByRole('button', { name: 'Apply', exact: true }).click();
  await da.waitFor({ state: 'detached', timeout: 5000 });
  const ta = await rowText('allg');
  ok(await rowMode('allg') === 'Pick' && ta.includes('1 of 2') && !ta.includes(EXCEPT), `all-sources record, Pick 1: reads "1 of 2" (${ta})`);

  // Back to All: the every-except text returns.
  await group('allg').getByText('All', { exact: true }).click();
  ok((await rowText('allg')).includes(EXCEPT), 'back on All: every-except again');
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? `test-setup-live-quickconnect-row: ${fail} failure(s)` : 'test-setup-live-quickconnect-row: all passed');
process.exit(fail ? 1 : 0);
