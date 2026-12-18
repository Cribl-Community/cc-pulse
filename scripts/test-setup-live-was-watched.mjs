// Spec 086 review R2 (D5): a source the deployment record watched that now uses QuickConnect stays in the
// choice while it is ticked. The Drawer shows it ticked; Apply (after ticking another source) and Include must
// not drop it behind the user's back. Only the user's untick removes it. A browser pass over the real live
// Setup with the API faked, as in test-setup-live-quickconnect-row.mjs.
// Run: node scripts/test-setup-live-was-watched.mjs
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

ok(/const picked = keepPicked\(liveDrawerRow, /.test(src), 'source: applyDrawer keeps was-watched ticks (keepPicked)');
ok(/wantOn && extra \? keepPicked\(g, extra, /.test(src), 'source: toggleOn keeps was-watched ticks (keepPicked)');

const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) { process.exit(fail ? 1 : 0); }

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-live-was-watched-'));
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
// Two sources on Routes, and http:qc that the record watched but that now uses QuickConnect.
const fixture = {
  groups: [{ id: 'wg', workerCount: 1 }],
  packs: { wg: [{ id: 'cribl-pulse', version: '1.6.0' }] },
  inputs: {
    wg: [
      { id: 'a', type: 'syslog' }, { id: 'b', type: 'tcp' },
      { id: 'qc', type: 'http', sendToRoutes: false, connections: [{ output: 's3_archive' }] },
    ],
  },
  kv: { 'deployments/wg': rec('wg', ['syslog:a', 'http:qc']) },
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

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`file://${join(dir, 'index.html')}`);
  const rowOf = (id) => page.getByRole('row').filter({ has: page.getByText(id, { exact: true }) }).first();
  await rowOf('wg').waitFor({ timeout: 15000 });
  const rowText = async () => (await rowOf('wg').innerText()).replace(/\s+/g, ' ');
  const group = page.locator('[aria-label="Sources to watch on wg"]');
  const dialog = page.getByRole('dialog', { name: 'Sources on wg' });
  const qcBox = () => dialog.getByRole('checkbox', { name: /^http:qc · QuickConnect/ });
  const open = async () => { await group.getByText('Pick', { exact: true }).click(); await dialog.waitFor({ timeout: 5000 }); };
  const apply = async () => { await dialog.getByRole('button', { name: 'Apply', exact: true }).click(); await dialog.waitFor({ state: 'detached', timeout: 5000 }); };

  // Seeded from the record: both recorded keys, and the was-watched one counts in "x of y" as in the Drawer.
  ok((await rowText()).includes('2 of 3'), `seeded from the record: "2 of 3" (${await rowText()})`);

  // Open the Drawer: the was-watched source is ticked. Tick tcp:b only, Apply.
  await open();
  ok(await qcBox().isChecked(), 'Drawer: the was-watched QuickConnect source starts ticked');
  ok(await dialog.getByText('was watched, now QuickConnect', { exact: true }).count() === 1, 'Drawer: shows "was watched, now QuickConnect"');
  await dialog.getByRole('checkbox', { name: /^tcp:b ·/ }).click({ force: true });
  await apply();
  ok((await rowText()).includes('3 of 3'), `Apply after ticking another source keeps the was-watched one: "3 of 3" (${await rowText()})`);

  // Include the group (toggleOn, with this group's pack sources known): still kept.
  await rowOf('wg').getByRole('checkbox').first().click({ force: true });
  await page.waitForTimeout(200);
  ok((await rowText()).includes('3 of 3'), `Include keeps the was-watched source: "3 of 3" (${await rowText()})`);

  // Reopen: still ticked. Only the user's untick drops it.
  await open();
  ok(await qcBox().isChecked(), 'reopened Drawer: the was-watched source is still ticked');
  await qcBox().click({ force: true });
  await apply();
  ok((await rowText()).includes('2 of 3'), `the user's untick drops it: "2 of 3" (${await rowText()})`);
  await open();
  ok(!(await qcBox().isChecked()), 'after the untick, reopening shows it unticked');
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? `test-setup-live-was-watched: ${fail} failure(s)` : 'test-setup-live-was-watched: all passed');
process.exit(fail ? 1 : 0);
