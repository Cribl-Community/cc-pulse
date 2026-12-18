// Spec 086 review R3 (D5): in the Deploy picker, a deployed source that now uses QuickConnect stays in the choice,
// so it must be visible and decidable: ticked, untickable, tagged "was watched, now QuickConnect", counted in
// "x/y selected", and "will stop" once unticked. With only that key recorded the count must not read 0/N while the
// plan still deploys it. A browser pass over the real Deploy picker with the API faked.
// Run: node scripts/test-deploy-was-watched.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(join(root, 'src/pages/Deploy.tsx'), 'utf8');

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

ok(/nowQuickConnect\(prevDeploy\?\.inputs, inputs\)/.test(src), 'source: Deploy finds was-watched sources with nowQuickConnect');
ok(/\bWAS_WATCHED\b/.test(src), 'source: Deploy shows WAS_WATCHED');

const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) { process.exit(fail ? 1 : 0); }

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-deploy-was-watched-'));
const entry = join(dir, 'entry.tsx');
const out = join(dir, 'app.js');
writeFileSync(entry, `
import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { Deploy } from ${JSON.stringify(join(root, 'src/pages/Deploy.tsx'))};
createRoot(document.getElementById('root')).render(h(Deploy, { group: 'wg', embedded: true }));
`);

const API = `
const bag = () => globalThis.__API;
export function listGroups() { return Promise.resolve([{ id: 'wg', workerCount: 1 }]); }
export function listPacks() { return Promise.resolve([{ id: 'cribl-pulse', version: '0.0.0' }]); }
export function listInputs(g) { return Promise.resolve(bag().inputs[g] || []); }
export function listDatasets() { return Promise.resolve([{ id: 'pulse_metrics_pq', format: 'parquet' }]); }
export function kvGet(k, d) { return Promise.resolve(Object.prototype.hasOwnProperty.call(bag().kv, k) ? bag().kv[k] : d); }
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
      b.onResolve({ filter: /\/api$/ }, (args) => (args.importer.endsWith('Deploy.tsx') ? { path: 'api', namespace: 'fake' } : undefined));
      b.onResolve({ filter: /\/state$/ }, (args) => (args.importer.endsWith('Deploy.tsx') ? { path: 'state', namespace: 'fake' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (args) => ({ loader: 'js', resolveDir: root, contents: args.path === 'api' ? API : STATE }));
    },
  }],
});

const DS = 'pulse_metrics_pq';
// Two sources on Routes, http:qc that the record watched and that now uses QuickConnect, and http:qc2 (QuickConnect,
// never watched). The record names http:qc only: the case where the count used to read 0/2.
const fixture = {
  inputs: {
    wg: [
      { id: 'a', type: 'syslog' }, { id: 'b', type: 'tcp' },
      { id: 'qc', type: 'http', sendToRoutes: false, connections: [{ output: 's3_archive' }] },
      { id: 'qc2', type: 'http', sendToRoutes: false, connections: [{ output: 's3_archive' }] },
    ],
  },
  kv: { 'deployments/wg': { group: 'wg', inputs: ['http:qc'], filter: '', at: '2026-11-01T00:00:00Z', pack: '1.6.0', dataset: DS, destination: 'pulse_lake_pq' } },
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
<script>window.CRIBL_BASE_PATH = '/app-ui/pulse'; window.CRIBL_API_URL = 'http://127.0.0.1:9/api/v1'; globalThis.__API = ${JSON.stringify(fixture)}; globalThis.__PULSE = ${JSON.stringify(pulse)}; globalThis.__PULSE.refresh = () => Promise.resolve(); globalThis.__PULSE.setSettings = () => {};</script>
<script src="app.js"></script></body></html>`);

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`file://${join(dir, 'index.html')}`);
  const qcBox = page.getByRole('checkbox', { name: /^http:qc · QuickConnect/ });
  const qc2Box = page.getByRole('checkbox', { name: /^http:qc2 · QuickConnect/ });
  await qcBox.waitFor({ timeout: 15000 });
  const count = page.getByText(/^\d+\/\d+ selected$/);
  await page.getByText('1/3 selected', { exact: true }).waitFor({ timeout: 5000 }).catch(() => undefined);

  // Seeded from the record: the was-watched source is ticked, can be unticked, and is counted.
  ok(await qcBox.isChecked(), 'the was-watched QuickConnect source starts ticked');
  ok(await qcBox.isEnabled(), 'the was-watched QuickConnect source can be unticked');
  ok(await page.getByText('was watched, now QuickConnect', { exact: true }).count() === 1, 'it is tagged "was watched, now QuickConnect"');
  ok((await count.innerText()) === '1/3 selected', `the count includes it: "1/3 selected" (${await count.innerText()})`);
  ok(await page.getByText('Tick at least one source.', { exact: true }).count() === 0, 'no "Tick at least one source." while it is ticked');
  // A QuickConnect source the record never watched stays locked.
  ok(!(await qc2Box.isChecked()) && !(await qc2Box.isEnabled()), 'a never-watched QuickConnect source stays locked and unticked');

  // The user's untick drops it: "will stop", 0/3, and the deploy is blocked.
  await qcBox.click({ force: true });
  await page.waitForTimeout(200);
  ok(!(await qcBox.isChecked()), 'unticking the was-watched source works');
  ok((await count.innerText()) === '0/3 selected', `after the untick: "0/3 selected" (${await count.innerText()})`);
  ok(await page.getByText('will stop', { exact: true }).count() === 1, 'after the untick it is tagged "will stop"');
  ok(await page.getByText('Tick at least one source.', { exact: true }).count() === 1, 'after the untick: "Tick at least one source."');

  // Ticking it again is allowed (it was the user's earlier choice); Tick all leaves qc2 out.
  await page.getByRole('button', { name: 'Tick all', exact: true }).click();
  await page.waitForTimeout(200);
  ok((await count.innerText()) === '3/3 selected' && await qcBox.isChecked() && !(await qc2Box.isChecked()),
    `Tick all ticks a, b and the was-watched source, not qc2 (${await count.innerText()})`);
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? `test-deploy-was-watched: ${fail} failure(s)` : 'test-deploy-was-watched: all passed');
process.exit(fail ? 1 : 0);
