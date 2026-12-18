// Spec 089 F5: a re-run's Choose worker groups and Listen steps (D5, D6).
// Run: node scripts/test-rerun-listen.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-rerun-listen-'));
const esb = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(dir, out)}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
esb('src/lib/setup.ts', 'setup.mjs');
esb('src/lib/listenStep.ts', 'listen.mjs');
const S = await import(join(dir, 'setup.mjs'));
const L = await import(join(dir, 'listen.mjs'));

/* ── Pure helpers ── */
ok(S.rerunTicks([{ id: 'a', workers: 2, deployed: true }, { id: 'b', workers: 0, deployed: true }, { id: 'c', workers: 1, deployed: false }]).join() === 'a',
  'rerunTicks: the deployed groups with workers');
ok(S.deployedNote({ rerun: true, deployed: true, ticked: true }) === 'deployed' && S.deployedNote({ rerun: true, deployed: true, ticked: false }) === S.STAYS_DEPLOYED
  && S.deployedNote({ rerun: true, deployed: false, ticked: false }) === undefined && S.deployedNote({ rerun: false, deployed: true, ticked: false }) === undefined,
  'deployedNote: "deployed" when ticked, STAYS_DEPLOYED when unticked, nothing for a new group or a first run');
ok(L.rerunWin({ startS: 99, endS: 400 }, 100_000) === null && L.rerunWin({ startS: 100, endS: 400 }, 100_500)?.startS === 100 && L.rerunWin(null, 1) === null
  && L.rerunWin({ startS: 1, endS: 2 }, undefined)?.startS === 1, 'rerunWin: a window from before the re-run is dropped, one from during it is kept');

/* ── Wiring ── */
const setupSrc = strip(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'));
const listenSrc = strip(readFileSync(join(root, 'src/components/SetupListen.tsx'), 'utf8'));
ok(/rerun\s*\?\s*rerunListenPlan\(targets, deployed, settings, fresh/.test(listenSrc) && /: setupListenPlan\(targets, settings, fresh/.test(listenSrc),
  'SetupListen runs rerunListenPlan in a re-run and setupListenPlan on a first run');
ok(/const win = rerun \? rerunWin\(winIn, rerun\.startedAt\) : winIn/.test(listenSrc) && /void readWin\(\)\.then/.test(listenSrc), 'a re-run still reads setup/listen, filtered by rerunWin');
ok(/rerun=\{rerun\} deployed=\{deployedGroups\}/.test(setupSrc), 'Setup passes the re-run and the deployed groups to SetupListen');

/* ── Browser pass over the real Setup ── */
const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) { rmSync(dir, { recursive: true, force: true }); process.exit(1); }

writeFileSync(join(dir, 'entry.tsx'), `
import { createElement as h, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Setup } from ${JSON.stringify(join(root, 'src/pages/Setup.tsx'))};
createRoot(document.getElementById('root')).render(
  h(MemoryRouter, { initialEntries: [globalThis.__VIEW] }, h(Suspense, { fallback: 'loading' }, h(Setup))));
`);
const API = `
const bag = () => globalThis.__API;
export function listGroups() { return Promise.resolve(bag().groups); }
export function listPacks(g) { return Promise.resolve([]); }
export function listInputs(g) { return Promise.resolve(bag().inputs[g] || []); }
export function kvGet(k, d) { return Promise.resolve(Object.prototype.hasOwnProperty.call(bag().kv, k) ? bag().kv[k] : d); }
export function listPackInputs() { return Promise.resolve([]); }
export function listPackRoutes() { return Promise.resolve([]); }
export function api(path) { return Promise.resolve({ items: [{ version: '4.19.0' }] }); }
`;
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
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (args) => ({ loader: 'js', resolveDir: root,
        contents: args.path === 'api' ? API : 'export function usePulse() { return globalThis.__PULSE; }' }));
    },
  }],
});

const LEARN = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const settings = { dataset: 'pulse_metrics_pq', destination: 'pulse_lake_pq', routeFilter: 'true', learning: LEARN, rollup: 'off', refresh: '5m',
  notify: { targets: ['slack_noc'], email: '', routes: [] }, searchLoad: 'hourly', searchLoadChosenAt: '2026-01-01T00:00:00.000Z', rollCall: { hour: 7, minute: 0, tz: 'UTC', allClear: false } };
const nowS = Math.floor(Date.now() / 1000);
const rec = { group: 'prod-us', inputs: ['syslog:a'], filter: 'true', at: '2026-12-01T00:00:00.000Z', pack: '1.6.0' };
const page = (kv, view, startedAt) => `<!doctype html><html><body><div id="root"></div>
<script>
globalThis.__VIEW = ${JSON.stringify(view)};
window.CRIBL_BASE_PATH = '/app-ui/pulse'; window.CRIBL_API_URL = 'http://cribl.test/api/v1';
globalThis.__API = ${JSON.stringify({ groups: [{ id: 'prod-us', workerCount: 2 }, { id: 'dev', workerCount: 1 }],
    inputs: { 'prod-us': [{ id: 'a', type: 'syslog' }, { id: 'b', type: 'syslog' }], dev: [{ id: 'c', type: 'syslog' }] }, kv: { 'deployments/prod-us': rec, ...kv } })};
globalThis.__PULSE = ${JSON.stringify({ settings, fleet: [], deployments: [rec], newestDeployment: rec, run: { rerun: true, startedAt }, runLoaded: true })};
globalThis.__PULSE.refresh = () => Promise.resolve(); globalThis.__PULSE.startRerun = () => {}; globalThis.__PULSE.endRerun = () => {};
globalThis.__JOBS = []; globalThis.__WRITES = [];
window.fetch = async (input, init) => {
  const u = String(input); const m = ((init && init.method) || 'GET').toUpperCase();
  const json = (b) => new Response(JSON.stringify(b), { status: 200 });
  if (m === 'POST' && /\\/search\\/jobs$/.test(u)) { globalThis.__JOBS.push(JSON.parse(init.body).query); return json({ items: [{ id: 'j' + globalThis.__JOBS.length }] }); }
  if (/\\/status$/.test(u)) return json({ items: [{ status: 'completed' }] });
  if (/\\/results/.test(u)) return new Response('', { status: 200 });
  if (m !== 'GET') globalThis.__WRITES.push(m + ' ' + u);
  return json({ items: [] });
};
</script>
<script src="app.js"></script></body></html>`;
// An open window from the first run, started before the re-run.
writeFileSync(join(dir, 'stale.html'), page({ 'setup/listen': { startS: nowS - 60, endS: nowS + 240, groups: ['prod-us'] } }, '/?view=stream', nowS * 1000));
// A window started during the re-run: a reload resumes it.
writeFileSync(join(dir, 'resume.html'), page({ 'setup/listen': { startS: nowS - 30, endS: nowS + 270, groups: ['prod-us'] } }, '/?view=listen', (nowS - 120) * 1000));

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
const btn = (p, name) => p.getByRole('button', { name, exact: true });
try {
  const p = await browser.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(`file://${join(dir, 'stale.html')}`);
  const row = (id) => p.getByRole('row').filter({ has: p.getByText(id, { exact: true }) });
  await row('prod-us').getByRole('checkbox').waitFor({ timeout: 15000 });
  await p.waitForFunction(() => /deployed/.test(document.body.innerText), null, { timeout: 5000 }).catch(() => undefined);
  ok(await row('prod-us').getByRole('checkbox').isChecked() && !(await row('dev').getByRole('checkbox').isChecked()), 'step 1 opens with the deployed group ticked and the new one not');
  const prodText = await row('prod-us').innerText();
  ok(/^prod-us\s*deployed\b/.test(prodText.trim()) &&/1 of 2/.test(prodText), `the deployed row shows "deployed" and its watched source (${prodText.replace(/\s+/g, ' ')})`);
  ok(!/deployed/.test(await row('dev').innerText()),'a new group is not marked deployed');
  await row('prod-us').getByRole('checkbox').click({ force: true });
  await p.waitForFunction(() => document.body.innerText.includes('Stays as it is: the guide never removes Pulse'), null, { timeout: 5000 });
  ok((await row('prod-us').innerText()).includes('Stays as it is: the guide never removes Pulse'), 'unticking the deployed group shows "Stays as it is: the guide never removes Pulse"');
  await row('dev').getByRole('checkbox').click({ force: true });
  await btn(p, 'Next').click();
  await p.getByText('Pulse measures every sender key for a few minutes', { exact: true }).waitFor({ timeout: 15000 });
  const start = btn(p, 'Start listening…');
  await start.waitFor({ timeout: 10000 });
  ok(await p.getByText(/^Listening on prod-us since/).count() === 0, 'the window from before the re-run is not reused: the step offers Start listening');
  await start.click();
  let d = p.getByRole('dialog');
  await d.waitFor({ timeout: 5000 });
  let t = await d.innerText();
  ok(t.includes('dev: installs the pack and route') && !t.includes('prod-us'), `an unticked deployed group is not in the Listen plan (${t.replace(/\s+/g, ' ').slice(0, 300)})`);
  await d.getByRole('button', { name: 'Cancel', exact: true }).click();
  await d.waitFor({ state: 'hidden', timeout: 5000 });
  await btn(p, 'Previous').click();
  await row('prod-us').getByRole('checkbox').waitFor({ timeout: 10000 });
  await row('prod-us').getByRole('checkbox').click({ force: true });
  await btn(p, 'Next').click();
  await start.waitFor({ timeout: 10000 });
  await start.click();
  d = p.getByRole('dialog');
  await d.waitFor({ timeout: 5000 });
  t = await d.innerText();
  ok(t.includes('prod-us: probe only') && t.includes('dev: installs the pack and route'), 'the confirmation lists each ticked group with probe only / installs the pack and route');
  ok(/sets its route at the top of the routing table[^.]*: dev\./.test(t) && /PULSE_PROBE_RULES, then commits and deploys: prod-us\./.test(t),
    'the pack and route text names only the new group; the probe text names the deployed group');
  await d.getByRole('button', { name: 'Cancel', exact: true }).click();
  await d.waitFor({ state: 'hidden', timeout: 5000 });
  ok((await p.evaluate(() => globalThis.__WRITES)).length === 0, 'asking writes nothing');
  await btn(p, 'Previous').click();
  await row('dev').getByRole('checkbox').waitFor({ timeout: 10000 });
  await row('dev').getByRole('checkbox').click({ force: true });
  await btn(p, 'Next').click();
  await start.waitFor({ timeout: 10000 });
  await start.click();
  d = p.getByRole('dialog');
  await d.waitFor({ timeout: 5000 });
  ok((await d.innerText()).includes('prod-us: probe only'), 'only the deployed group: probe only');
  await d.getByRole('button', { name: 'Start listening', exact: true }).click();
  await p.locator('ol.plan').waitFor({ timeout: 5000 });
  const planText = await p.locator('ol.plan').innerText();
  ok(/Probe variables on prod-us/.test(planText) && !/Install \/ upgrade pack/.test(planText) && !/Route /.test(planText) && !/Destination/.test(planText) && !/Lake dataset/.test(planText),
    `Start listening on a deployed group runs rerunListenPlan: no pack, route, destination or dataset step (${planText.replace(/\s+/g, ' ').slice(0, 300)})`);
  await p.waitForTimeout(500);
  const writes = await p.evaluate(() => globalThis.__WRITES);
  ok(!writes.some((w) => /\/packs|\/routes|\/outputs/.test(w)), `no pack, route or destination write (${writes.join(' | ').slice(0, 300)})`);
  await p.close();

  const r = await browser.newPage();
  r.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await r.goto(`file://${join(dir, 'resume.html')}`);
  await r.getByText(/^Listening on prod-us since \d\d:\d\d UTC\./).waitFor({ timeout: 15000 });
  ok(await btn(r, 'Start listening…').count() === 0, 'a window started during the re-run resumes after a reload');
  await r.close();
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fail ? `test-rerun-listen: ${fail} failure(s)` : 'test-rerun-listen: all passed');
process.exit(fail ? 1 : 0);
