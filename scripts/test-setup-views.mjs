// Spec 068: Setup is one page with Overview / Stream / Search views, a guided first run (Capra Stepper) and a Deploy per scope.
// Browser pass over the real Setup (Alerts and the Health check are stubbed: they have their own tests).
// Run: node scripts/test-setup-views.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';
import { LISTEN_KV, nextStep, previousStep, waitView } from './guide-walk.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) process.exit(1);

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-setup-views-'));
writeFileSync(join(dir, 'entry.tsx'), `
import { createElement as h, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Setup } from ${JSON.stringify(join(root, 'src/pages/Setup.tsx'))};
createRoot(document.getElementById('root')).render(
  h(MemoryRouter, { initialEntries: [globalThis.__VIEW || '/'] }, h(Suspense, { fallback: 'loading' }, h(Setup))));
`);
const API = `
const bag = () => globalThis.__API;
export function listGroups() { return Promise.resolve(bag().groups); }
export function listPacks(g) { return Promise.resolve(bag().packs[g] || []); }
export function listInputs(g) { return Promise.resolve(bag().inputs[g] || []); }
export function kvGet(k, d) { return Promise.resolve(Object.prototype.hasOwnProperty.call(bag().kv, k) ? bag().kv[k] : d); }
export function listPackInputs() { return Promise.resolve([]); }
export function listPackRoutes() { return Promise.resolve([]); }
export function api(path) { return Promise.resolve({ items: [{ version: '4.19.0' }] }); }
`;
const STATE = `export function usePulse() { return globalThis.__PULSE; }`;
const stub = (name) => `export function ${name}() { return null; }${name === 'HealthSection' ? ' export function HealthSummary() { return null; }' : ''}`;
await build({
  entryPoints: [join(dir, 'entry.tsx')], bundle: true, format: 'iife', platform: 'browser', outfile: join(dir, 'app.js'), logLevel: 'error', jsx: 'automatic',
  loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.woff': 'empty', '.woff2': 'empty', '.ttf': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}' },
  plugins: [{
    name: 'fakes',
    setup(b) {
      const mine = (args) => args.importer.endsWith('Setup.tsx');
      b.onResolve({ filter: /\/Alerts$/ }, (args) => (mine(args) ? { path: 'Alerts', namespace: 'stub' } : undefined));
      b.onResolve({ filter: /\/HealthSection$/ }, (args) => (mine(args) ? { path: 'HealthSection', namespace: 'stub' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ loader: 'js', contents: stub(args.path) }));
      b.onResolve({ filter: /\/api$/ }, (args) => (mine(args) ? { path: 'api', namespace: 'fake' } : undefined));
      b.onResolve({ filter: /\/state$/ }, (args) => (mine(args) ? { path: 'state', namespace: 'fake' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (args) => ({ loader: 'js', resolveDir: root, contents: args.path === 'api' ? API : STATE }));
    },
  }],
});

const LEARN = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const DS = 'pulse_metrics_pq';
const settings = {
  dataset: DS, destination: 'pulse_lake_pq', routeFilter: 'true', learning: LEARN, rollup: 'off', refresh: '5m',
  notify: { targets: ['slack_noc'], email: '', routes: [] },
  searchLoad: 'hourly', searchLoadChosenAt: '2026-01-01T00:00:00.000Z', rollCall: { hour: 7, minute: 0, tz: 'UTC', allClear: false },
};
const fixture = {
  groups: [{ id: 'prod-us', workerCount: 2 }, { id: 'dmz', workerCount: 1 }],
  packs: { 'prod-us': [], dmz: [] },
  inputs: { 'prod-us': [{ id: 'a', type: 'syslog' }], dmz: [{ id: 'a', type: 'syslog' }] },
  kv: { ...LISTEN_KV },
};
const html = (view, pulse) => `<!doctype html><html><body><div id="root"></div>
<script>window.CRIBL_BASE_PATH = '/app-ui/pulse'; globalThis.__VIEW = ${JSON.stringify(view)}; globalThis.__API = ${JSON.stringify(fixture)}; globalThis.__PULSE = ${JSON.stringify(pulse)}; globalThis.__PULSE.refresh = () => Promise.resolve();</script>
<script src="app.js"></script></body></html>`;
const fresh = { settings, fleet: [] }; // nothing deployed: the guide
const deployed = { settings, fleet: [], newestDeployment: { at: '2026-11-01T00:00:00Z' } }; // something is deployed: the tabs
writeFileSync(join(dir, 'guide.html'), html('/', fresh));
writeFileSync(join(dir, 'overview.html'), html('/', deployed));
writeFileSync(join(dir, 'stream.html'), html('/?view=stream', deployed));
writeFileSync(join(dir, 'search.html'), html('/?view=search', deployed));

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
const open = async (name) => {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`file://${join(dir, `${name}.html`)}`);
  return page;
};
const row = (page, id) => page.getByRole('row').filter({ has: page.getByText(id, { exact: true }) });
const btn = (page, name) => page.getByRole('button', { name, exact: true });
try {
  /* ── D3: the guided first run ── */
  const g = await open('guide');
  await waitView(g, 'stream');
  ok(await g.getByRole('navigation', { name: 'Setup steps' }).count() + await g.getByLabel('Setup steps').count() > 0, 'the guide shows the Stepper');
  ok(await g.getByLabel('Setup views').count() === 0, 'the guide shows no view tabs');
  ok(await g.getByText('Choose worker groups', { exact: false }).count() > 0 && await g.getByText('Sender keys', { exact: false }).count() > 0
    && await g.getByText('Set up alerts', { exact: false }).count() > 0, 'the five steps are named');
  ok(await btn(g, 'Previous').count() === 0 && await btn(g, 'Next').count() === 1 && await btn(g, 'Skip the guide').count() === 1, 'step 1: Next and Skip the guide, no Previous');
  ok(await btn(g, 'Deploy Stream').count() === 0 && await btn(g, 'Deploy everything').count() === 0, 'step 1: no Deploy button');
  await row(g, 'prod-us').waitFor({ timeout: 15000 });
  await nextStep(g, 'listen');
  ok(await btn(g, 'Previous').count() === 1 && await btn(g, 'Next').count() === 1 && await btn(g, 'Cancel').count() === 1, 'step 2 (Listen): Previous, Cancel and Next');
  ok(await btn(g, 'Refresh').count() >= 1, 'step 2 (Listen) has a Refresh action');
  await nextStep(g, 'keys');
  ok(await btn(g, 'Previous').count() === 1 && await btn(g, 'Next').count() === 1, 'step 3 (Sender keys): Previous and Next');
  await nextStep(g, 'search');
  ok(await btn(g, 'Previous').count() === 1 && await btn(g, 'Next').count() === 1, 'step 4: Previous and Next');
  ok(await g.getByText('Cribl Search alerts', { exact: true }).count() === 1 && await btn(g, 'Deploy Search').count() === 0, 'step 4 is the Search view, with no Deploy Search in the guide');
  await nextStep(g, 'overview');
  ok(await btn(g, 'Next').count() === 0 && await btn(g, 'Deploy everything').count() === 1, 'step 5: Deploy everything, no Next');
  await previousStep(g, 'search');
  await previousStep(g, 'keys');
  await previousStep(g, 'listen');
  await previousStep(g, 'stream');
  await btn(g, 'Skip the guide').click();
  await waitView(g, 'overview');
  ok(await g.getByLabel('Setup views').count() > 0 && await g.getByLabel('Setup steps').count() === 0, 'Skip the guide shows the view tabs instead of the Stepper');
  await g.close();

  /* ── D2: the views ── */
  const o = await open('overview');
  await waitView(o, 'overview');
  ok(await o.getByLabel('Setup views').count() > 0, 'a deployed Setup shows the view tabs');
  const names = await o.getByLabel('Setup views').getByRole('link').allInnerTexts();
  ok(names.join() === 'Overview,Stream,Search', `the tabs are Overview, Stream, Search (${names.join()})`);
  ok(await btn(o, 'Deploy everything').count() === 1 && await btn(o, 'Deploy Stream').count() === 0 && await btn(o, 'Deploy Search').count() === 0, 'Overview has Deploy everything only');
  ok(await o.getByText('Stream', { exact: true }).count() > 0 && await o.getByText('Search', { exact: true }).count() > 0 && await btn(o, 'Open Stream').count() === 1 && await btn(o, 'Open Search').count() === 1, 'Overview has a Stream card and a Search card with Open …');
  ok(await o.getByRole('table', { name: 'Worker groups' }).count() === 0, 'Overview has no worker groups table');
  await btn(o, 'Open Stream').click();
  await waitView(o, 'stream');
  ok(await row(o, 'prod-us').count() === 1, 'Open Stream shows the worker groups');
  await o.close();

  const s = await open('stream');
  await row(s, 'prod-us').waitFor({ timeout: 15000 });
  ok(await btn(s, 'Deploy Stream').count() === 1 && await btn(s, 'Deploy everything').count() === 0 && await btn(s, 'Deploy Search').count() === 0, 'Stream has Deploy Stream only');
  ok(await s.getByText('Cribl Search alerts', { exact: true }).count() === 0, 'Stream has no Search card');

  /* ── D4: Deploy Stream deploys the ticked groups and no Search ── */
  const dep = btn(s, 'Deploy Stream');
  ok(await dep.isDisabled(), 'Deploy Stream is disabled while no group is ticked');
  await row(s, 'prod-us').getByRole('checkbox').click({ force: true });
  ok(await dep.isEnabled(), 'Deploy Stream is enabled once a group is ticked');
  await dep.click();
  const dlg = s.getByRole('dialog');
  await dlg.waitFor({ timeout: 5000 });
  const streamText = await dlg.innerText();
  ok(streamText.includes('prod-us') && !streamText.includes('Cribl Search') && !streamText.includes('dmz'), `the Stream confirmation names the ticked group and no Search (${streamText.slice(0, 160).replace(/\n/g, ' | ')})`);
  ok(/Deploy Pulse to 1 worker group\?/.test(streamText), 'the Stream confirmation is titled for the groups only');
  await dlg.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dlg.waitFor({ state: 'hidden', timeout: 5000 });
  await s.close();

  const q = await open('search');
  await q.getByText('Cribl Search alerts', { exact: true }).waitFor({ timeout: 15000 });
  ok(await btn(q, 'Deploy Search').count() === 1 && await btn(q, 'Deploy everything').count() === 0 && await btn(q, 'Deploy Stream').count() === 0, 'Search has Deploy Search only');
  ok(await btn(q, 'change').count() > 0, 'Search has the schedule card (collapsed once deployed)');
  ok(await q.getByRole('table', { name: 'Worker groups' }).count() === 0, 'Search has no worker groups table');
  await row(q, 'prod-us').count(); // none
  const sd = btn(q, 'Deploy Search');
  ok(await sd.isEnabled(), 'Deploy Search needs no group');
  await sd.click();
  const dq = q.getByRole('dialog');
  await dq.waitFor({ timeout: 5000 });
  const searchText = await dq.innerText();
  ok(searchText.includes('Cribl Search') && !searchText.includes('prod-us'), `the Search confirmation names Cribl Search and no group (${searchText.slice(0, 160).replace(/\n/g, ' | ')})`);
  ok(/Deploy Cribl Search\?/.test(searchText), 'the Search confirmation is titled for Search only');
  await q.close();
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fail ? `test-setup-views: ${fail} failure(s)` : 'test-setup-views: all passed');
process.exit(fail ? 1 : 0);
