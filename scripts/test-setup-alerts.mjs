// F9: Cribl Search alerts row on Setup. Source checks plus browser pass with a fleetPlan spy.
// Run: node scripts/test-setup-alerts.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const setupSrc = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
const alertsSrc = readFileSync(join(root, 'src/components/SetupAlerts.tsx'), 'utf8');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const setupCode = strip(setupSrc);

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

ok((alertsSrc.match(/^export /gm) ?? []).length === 1 && /export function SetupAlerts\(/.test(alertsSrc), 'SetupAlerts.tsx exports only SetupAlerts');
ok(/Schedules enabled/.test(alertsSrc) && !/include Search in this deploy/.test(alertsSrc), 'the switch label is in SetupAlerts, the include-Search tick is gone (spec 068 D5)');
ok(!/settings\/alerts|change in Alerts/.test(alertsSrc), 'no link to the old Alerts tab (the settings are right below the card)');
ok(/Switch/.test(alertsSrc) && !/Checkbox/.test(alertsSrc), 'SetupAlerts uses the Capra Switch');
ok((setupSrc.match(/^export /gm) ?? []).length === 1 && /export function Setup\(/.test(setupSrc), 'Setup.tsx still exports only Setup');
ok(/SetupAlerts/.test(setupSrc) && /hostOrigin\(/.test(setupCode), 'Setup wires SetupAlerts and hostOrigin for fleetPlan');
ok(/alerts:\s*inp\.alerts/.test(setupCode) && /enabled:\s*schedulesOn/.test(setupCode), 'fleetPlan gets alerts (from the scope) and enabled (from state)');
ok(/CRIBL_BASE_PATH/.test(setupCode), 'fleetPlan passes window.CRIBL_BASE_PATH in link');
for (const banned of ['loadRollupContext', 'savedStatus', 'alertsStatus'])
  ok(!setupCode.includes(banned), `Setup.tsx does not call ${banned}`);
ok(!/up to date/.test(alertsSrc), 'the alerts block does not label up to date');
ok(/scopeBlocked\(sc, /.test(setupCode), 'Deploy is blocked by scopeBlocked: a Stream deploy with no group, or an invalid group');

const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) { process.exit(fail ? 1 : 0); }

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-setup-alerts-'));
const entry = join(dir, 'entry.tsx');
const out = join(dir, 'app.js');
writeFileSync(entry, `
import { createElement as h, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Setup } from ${JSON.stringify(join(root, 'src/pages/Setup.tsx'))};
createRoot(document.getElementById('root')).render(
  h(MemoryRouter, { initialEntries: [globalThis.__VIEW || '/'] }, h(Suspense, { fallback: 'loading' }, h(Setup))));
`);

const API = `
const bag = () => globalThis.__API;
export function listGroups() { bag().calls.push(['listGroups']); return Promise.resolve(bag().groups); }
export function listPacks(g) { bag().calls.push(['listPacks', g]); return Promise.resolve(bag().packs[g] || []); }
export function listInputs(g) { bag().calls.push(['listInputs', g]); return Promise.resolve(bag().inputs[g] || []); }
export function kvGet(k, d) { bag().calls.push(['kvGet', k]); return Promise.resolve(Object.prototype.hasOwnProperty.call(bag().kv, k) ? bag().kv[k] : d); }
export function listPackInputs() { return Promise.resolve([]); }
export function listPackRoutes() { return Promise.resolve([]); }
export function api(path) { bag().calls.push(['api', path]); return Promise.resolve({ items: [{ version: '4.19.0' }] }); }
`;
const STATE = `export function usePulse() { return globalThis.__PULSE; }`;
const SPY = `
import { fleetPlan as real } from ${JSON.stringify(join(root, 'src/lib/fleetPlan.ts'))};
export function fleetPlan(targets, settings, opts) {
  // Setup builds one plan per scope (all, stream, search): keep the last call of each kind.
  const kind = !opts.alerts ? 'stream' : targets.length ? 'all' : 'search';
  const plan = real(targets, settings, opts);
  (globalThis.__BY = globalThis.__BY || {})[kind] = { opts, lanes: plan.lanes.map((l) => l.id) };
  return plan;
}
`;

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
      // Spec 068: the Search view hosts the Alerts page (own tests: test-alerts-*); these tests are about Setup.
      b.onResolve({ filter: /\/Alerts$/ }, (args) => (args.importer.endsWith('Setup.tsx') ? { path: 'Alerts', namespace: 'alerts-stub' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'alerts-stub' }, () => ({ loader: 'js', contents: 'export function Alerts() { return null; }' }));
      b.onResolve({ filter: /\/api$/ }, (args) => (args.importer.endsWith('Setup.tsx') ? { path: 'api', namespace: 'fake' } : undefined));
      b.onResolve({ filter: /\/state$/ }, (args) => (args.importer.endsWith('Setup.tsx') ? { path: 'state', namespace: 'fake' } : undefined));
      b.onResolve({ filter: /\/fleetPlan$/ }, (args) => (args.importer.endsWith('Setup.tsx') ? { path: 'fleetPlan', namespace: 'fake' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (args) => ({
        loader: 'js', resolveDir: root, contents: args.path === 'api' ? API : args.path === 'state' ? STATE : SPY,
      }));
    },
  }],
});

const LEARN = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const DS = 'pulse_metrics_pq';
const pulse = {
  settings: {
    dataset: DS, destination: 'pulse_lake_pq', routeFilter: 'true', learning: LEARN, rollup: 'off',
    notify: { targets: ['slack_noc'], email: 'ops@acme.io', routes: [] }, refresh: '5m',
    searchLoad: 'hourly', searchLoadChosenAt: '2026-01-01T00:00:00.000Z', rollCall: { hour: 7, minute: 0, tz: 'UTC', allClear: false },
  },
  fleet: [],
  newestDeployment: { at: '2026-11-01T00:00:00Z' }, // deployed: the tabs, not the guide (spec 068 D3)
};
const fixture = {
  calls: [],
  groups: [{ id: 'prod-us', workerCount: 2 }, { id: 'bad-pick', workerCount: 1 }],
  packs: { 'prod-us': [{ id: 'cribl-pulse', version: '1.4.0' }], 'bad-pick': [] },
  inputs: { 'prod-us': [{ id: 'a', type: 'syslog' }], 'bad-pick': [{ id: 'a', type: 'syslog' }] },
  kv: { 'deployments/prod-us': { group: 'prod-us', inputs: ['syslog:a'], filter: '', at: '2026-11-01T00:00:00Z', pack: '1.4.0', dataset: DS, destination: 'pulse_lake_pq' } },
};
for (const view of ['search', 'stream']) {
  writeFileSync(join(dir, `${view}.html`), `<!doctype html><html><body><div id="root"></div>
<script>window.CRIBL_BASE_PATH = '/app-ui/pulse'; globalThis.__VIEW = '/?view=${view}'; globalThis.__API = ${JSON.stringify(fixture)}; globalThis.__PULSE = ${JSON.stringify(pulse)};</script>
<script src="app.js"></script></body></html>`);
}

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`file://${join(dir, 'search.html')}`);
  await page.getByText('Cribl Search alerts').waitFor({ timeout: 15000 });

  ok(await page.getByRole('checkbox', { name: 'include Search in this deploy', exact: true }).count() === 0, 'no include-Search tick');
  const sw = page.getByRole('switch', { name: 'Schedules enabled', exact: true });
  ok(await sw.isChecked(), 'Schedules switch starts on');

  const body = await page.locator('body').innerText();
  ok(body.includes(DS) && body.includes('ops@acme.io') && body.includes('slack_noc'), 'dataset and notify targets are on the card');

  const deploy = page.getByRole('button', { name: 'Deploy Search', exact: true });
  ok(await deploy.isEnabled(), 'Deploy Search is enabled with no groups ticked');
  ok(await page.getByRole('button', { name: 'Deploy everything', exact: true }).count() === 0, 'the Search view has no Deploy everything');

  let by = await page.evaluate(() => globalThis.__BY);
  ok(by.search?.opts.alerts === true && by.search?.opts.enabled === true, 'the search scope starts with alerts true and schedules on');
  ok(by.search?.lanes.includes('search'), 'search lane is in the search scope');
  ok(by.stream?.opts.alerts === false && !by.stream?.lanes.includes('search'), 'the stream scope has alerts false and no search lane');
  ok(by.search?.opts.link?.base === '/app-ui/pulse', 'fleetPlan passes CRIBL_BASE_PATH in link');

  await sw.uncheck();
  by = await page.evaluate(() => globalThis.__BY);
  ok(by.search?.opts.enabled === false, 'fleetPlan enabled follows the schedules switch');
  await sw.check();

  const stream = await browser.newPage();
  stream.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await stream.goto(`file://${join(dir, 'stream.html')}`);
  const deployStream = stream.getByRole('button', { name: 'Deploy Stream', exact: true });
  await deployStream.waitFor({ timeout: 15000 });
  ok(await deployStream.isDisabled(), 'Deploy Stream is disabled with no group ticked');
  // Include is the Table's row selection (spec 039). The cell covers the visually hidden input, so force the click.
  await stream.getByRole('button', { name: 'New groups: All', exact: true }).click();
  await stream.getByRole('menuitem', { name: 'Pick', exact: true }).click();
  await stream.getByRole('row').filter({ has: stream.getByText('bad-pick', { exact: true }) }).getByRole('checkbox').click({ force: true });
  ok(await deployStream.isDisabled(), 'an invalid ticked group disables Deploy Stream');
  ok((await stream.locator('body').innerText()).includes('bad-pick') && (await stream.locator('body').innerText()).includes('pick at least one source'), 'invalid group is named');

  const calls = await stream.evaluate(() => globalThis.__API.calls.map((c) => c[0]));
  ok(!calls.includes('loadRollupContext') && !calls.includes('runSearch'), 'open does not run search jobs');
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? `test-setup-alerts: ${fail} failure(s)` : 'test-setup-alerts: all passed');
process.exit(fail ? 1 : 0);