// Spec 080 F6: the Setup guide's five steps and the Listen step (mockup A).
// Run: node scripts/test-setup-listen.mjs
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

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-setup-listen-'));
const esb = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(dir, out)}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
esb('src/lib/nav.ts', 'nav.mjs');
esb('src/lib/listenStep.ts', 'listen.mjs');
esb('src/lib/keyProbe.ts', 'probe.mjs');
const N = await import(join(dir, 'nav.mjs'));
const L = await import(join(dir, 'listen.mjs'));
const P = await import(join(dir, 'probe.mjs'));

/* ── AC1: the five steps ── */
ok(N.GUIDE_STEPS.map((g) => g.title).join('|') === 'Choose worker groups|Listen|Sender keys|Set up alerts|Deploy', 'GUIDE_STEPS: Choose worker groups, Listen, Sender keys, Set up alerts, Deploy');
ok(N.GUIDE_STEPS.map((g) => g.view).join() === 'stream,listen,keys,search,overview', 'each step is a view: stream, listen, keys, search, overview');
ok(N.isSetupView('listen') && N.isSetupView('keys') && N.SETUP_VIEWS.map((v) => v.key).join() === 'overview,stream,search', 'listen and keys are views of the guide, not view tabs');

/* ── AC2: Stepper / Setup Config template ── */
const setupSrc = strip(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'));
const listenSrc = strip(readFileSync(join(root, 'src/components/SetupListen.tsx'), 'utf8'));
ok(/<Stepper aria-label="Setup steps">/.test(setupSrc) && /GUIDE_STEPS\.map/.test(setupSrc), 'Setup renders GUIDE_STEPS in the Capra Stepper');
ok(/view === 'listen' && <SetupListen/.test(setupSrc) && /guideNavFor\(o\)/.test(setupSrc), 'the Listen view is SetupListen, with the guide footer (Previous / Cancel / Next)');
ok(/view === 'listen' \? 'Cancel'/.test(setupSrc) && /disabled=\{!!o\.nextDisabled\}/.test(setupSrc), 'the footer says Cancel on Listen and its Next can be disabled');

/* ── AC3: Refresh, the 60 s auto-refresh cleared on unmount, Updated … ago ── */
ok(L.updatedAgo(1_000, 21_000) === 'Updated 20 s ago' && L.updatedAgo(0, 0) === 'Updated 0 s ago' && L.updatedAgo(0, 180_000) === 'Updated 3 min ago', 'updatedAgo: "Updated 20 s ago", "Updated 3 min ago"');
{
  const t = { set: [], cleared: [] };
  let runs = 0;
  const timers = { setInterval: (fn, ms) => { t.set.push({ fn, ms }); return 42; }, clearInterval: (id) => t.cleared.push(id) };
  const stop = L.startAutoRefresh(() => { runs++; }, P.PROBE_REFRESH_S, timers);
  ok(runs === 1 && t.set.length === 1 && t.set[0].ms === 60_000, 'startAutoRefresh runs the probe at once, then every 60 s (PROBE_REFRESH_S)');
  t.set[0].fn();
  ok(runs === 2, 'each tick runs the probe again');
  stop();
  ok(t.cleared.join() === '42', 'the teardown clears the timer');
}
ok(/useEffect\(\(\) => \(win && !demo \? startAutoRefresh\(/.test(listenSrc), 'SetupListen starts the auto-refresh in an effect and returns its teardown (cleared on unmount)');
ok(/listenQuery\(settings\.dataset/.test(listenSrc) && /runSearch\(/.test(listenSrc) && (listenSrc.match(/runSearch\(/g) ?? []).length === 1, 'Refresh runs one ad-hoc search (listenQuery)');
const lq = P.listenQuery('pulse_metrics', 100, 400);
ok(lq.includes(P.probeQuery('pulse_metrics', 100, 400)) && lq.includes(P.probeTotalsQuery('pulse_metrics', 100, 400)) && /\| union \(/.test(lq), 'listenQuery is probeQuery and probeTotalsQuery in one search (union)');
const split = P.splitListenRows([
  { part: 'probe', worker_group: 'g', input: 'syslog:a', rule: 'host', senders: '3', events: '90', sender_slots: '6', port_values: 0, ip_values: 0 },
  { part: 'totals', worker_group: 'g', input: 'syslog:a', events: '90', slots: '2', asset_src: 'host' },
]);
ok(split.rows.length === 1 && split.rows[0].senders === 3 && split.totals.length === 1 && split.totals[0].slots === 2, 'splitListenRows: probe rows and totals, numbers parsed');

/* ── AC4: Next gated by listenReady ── */
ok(/listenReady\(win\.startS, nowS, totals, keyTotals\)/.test(listenSrc) && /nav\(\{ nextDisabled: !demo && !ready \}\)/.test(listenSrc), 'Next is disabled until listenReady(startS, now, totals)');

/* ── AC5: Listen 10 min more is confirmed; AC6 the window comes from KV setup/listen ── */
ok(/extendPlan\(groups/.test(listenSrc) && /onClick=\{\(\) => setAsk\('extend'\)\}/.test(listenSrc) && /onConfirm=\{\(\) => \{ void run\('extend'\); \}\}/.test(listenSrc), 'Listen 10 min more only opens a confirmation; the confirm runs extendPlan');
ok(/kvGet<ListenWindow \| null>\(LISTEN_KEY, null\)/.test(setupSrc) && /win=\{listenWin\}/.test(setupSrc) && /readWin=\{readListenWin\}/.test(setupSrc)
  && /void readWin\(\)\.then/.test(listenSrc), 'the Listen step reads KV setup/listen when it opens (a reload resumes there)');
ok(L.listenFlags({ options: [{ rule: 'host', matched: 1, changing: true, flags: [] }] }).map((f) => f.label).join() === 'Changing names found'
  && L.listenFlags({ options: [{ rule: 'ip', matched: 1, changing: false, flags: ['port'] }] }).map((f) => f.label).join() === 'Values carry a port'
  && L.listenFlags({ options: [{ rule: 'host', matched: 0.5, changing: true, flags: [] }] }).map((f) => f.label).join() === 'Listening', 'early flags: changing or port on a key naming ≥ 95 %, else Listening');
ok(L.listenGroups({ startS: 0, endS: 300, groups: ['a'] }, []).join() === 'a' && L.listenGroups({ startS: 0, endS: 300 }, ['b']).join() === 'b'
  && L.newListenWindow(100, ['a']).endS === 400, 'a reload resumes on the groups the window recorded; a new window is 5 min');
ok(L.perMinute(600, 3) === 200 && L.canExtend({ startS: 0, endS: 300 }) && !L.canExtend({ startS: 0, endS: 3600 }), 'events/min over the slots heard; no extend past 60 min');

/* ── R5: an ended window (an old one, or one from Measure keys) offers a new window, not +10 min in the past ── */
ok(L.canExtend({ startS: 0, endS: 300 }, 299) && !L.canExtend({ startS: 0, endS: 300 }, 300) && !L.canExtend({ startS: 0, endS: 300 }, 300 + 3600),
  'Listen 10 min more only while the window is open');
ok(L.canStart(null, 0) && !L.canStart({ startS: 0, endS: 300 }, 299) && L.canStart({ startS: 0, endS: 300 }, 300) && L.canStart({ startS: 0, endS: 300, groups: ['a'] }, 5000),
  'Start listening with no window, and again once the window has ended');
ok(L.startMode(null, ['a']) === 'listen' && L.startMode({ startS: 0, endS: 300 }, ['a']) === 'listen' && L.startMode({ startS: 0, endS: 300, groups: ['a'] }, []) === 'measure',
  'a new window: the Listen plan on ticked groups, else the probe variables again on the window\'s groups');
ok(/canStart\(win, nowS\) && !plan/.test(listenSrc) && /canExtend\(win, nowS\)/.test(listenSrc) && /measurePlan\(startGroups, \{ nowS: startS[,} ]/.test(listenSrc)
  && /newListenWindow\(startS, startGroups\)/.test(listenSrc), 'SetupListen offers Start listening on an ended window and hides Listen 10 min more');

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
const rowsWith = (slots) => [
  { part: 'probe', worker_group: 'prod-us', input: 'syslog:a', rule: 'host', senders: 4, events: 600, sender_slots: 4 * slots, port_values: 0, ip_values: 0 },
  { part: 'probe', worker_group: 'prod-us', input: 'syslog:a', rule: 'ip', senders: 40, events: 600, sender_slots: 40 * slots, port_values: 40, ip_values: 40 },
  { part: 'totals', worker_group: 'prod-us', input: 'syslog:a', events: 600, slots, asset_src: 'host' },
];
const page = (kv, view) => `<!doctype html><html><body><div id="root"></div>
<script>
globalThis.__VIEW = ${JSON.stringify(view)};
window.CRIBL_BASE_PATH = '/app-ui/pulse'; window.CRIBL_API_URL = 'http://cribl.test/api/v1';
globalThis.__API = ${JSON.stringify({ groups: [{ id: 'prod-us', workerCount: 2 }], inputs: { 'prod-us': [{ id: 'a', type: 'syslog' }] }, kv })};
globalThis.__PULSE = ${JSON.stringify({ settings, fleet: [] })}; globalThis.__PULSE.refresh = () => Promise.resolve();
globalThis.__SLOTS = 1; globalThis.__JOBS = []; globalThis.__WRITES = [];
window.fetch = async (input, init) => {
  const u = String(input); const m = ((init && init.method) || 'GET').toUpperCase();
  const json = (b) => new Response(JSON.stringify(b), { status: 200 });
  if (m === 'POST' && /\\/search\\/jobs$/.test(u)) { globalThis.__JOBS.push(JSON.parse(init.body).query); return json({ items: [{ id: 'j' + globalThis.__JOBS.length }] }); }
  if (/\\/status$/.test(u)) return json({ items: [{ status: 'completed' }] });
  if (/\\/results/.test(u)) return new Response((${rowsWith.toString()})(globalThis.__SLOTS).map((r) => JSON.stringify(r)).join('\\n'), { status: 200 });
  if (m !== 'GET') globalThis.__WRITES.push(m + ' ' + u);
  return json({ items: [] });
};
</script>
<script src="app.js"></script></body></html>`;
writeFileSync(join(dir, 'open.html'), page({ 'setup/listen': { startS: nowS - 30, endS: nowS + 270, groups: ['prod-us'] } }, '/?view=listen'));
writeFileSync(join(dir, 'none.html'), page({}, '/'));
// R5: a window that ended an hour ago (e.g. written by Measure keys).
writeFileSync(join(dir, 'ended.html'), page({ 'setup/listen': { startS: nowS - 3900, endS: nowS - 3600, groups: ['prod-us'] } }, '/?view=listen'));

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
const btn = (p, name) => p.getByRole('button', { name, exact: true });
try {
  const p = await browser.newPage();
  p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await p.goto(`file://${join(dir, 'open.html')}`);
  await p.getByText('Pulse measures every sender key for a few minutes', { exact: true }).waitFor({ timeout: 15000 });
  ok(await p.getByLabel('Setup steps').count() > 0, 'the Listen step shows the Stepper');
  await p.getByText(/^Listening on prod-us since \d\d:\d\d UTC\. Stops at \d\d:\d\d UTC\./).waitFor({ timeout: 10000 });
  ok(true, 'a reload resumes from KV setup/listen: the step shows the listen window, nothing to start');
  await p.getByText(/^Updated \d+ s ago$/).waitFor({ timeout: 10000 });
  ok(await p.evaluate(() => globalThis.__JOBS.length) === 1, 'opening the step runs the probe once (one ad-hoc search)');
  const q = await p.evaluate(() => globalThis.__JOBS[0]);
  ok(/pulse\.keyprobe/.test(q) && /pulse\.heartbeat/.test(q) && /union/.test(q), 'the search reads the probe and the heartbeat totals together');
  const table = p.getByRole('grid', { name: 'Sources heard' }).or(p.getByRole('table', { name: 'Sources heard' }));
  await p.getByText('syslog:a', { exact: true }).first().waitFor({ timeout: 5000 }).catch(async () => console.log((await p.locator('body').innerText()).slice(0, 1500)));
  const text = await table.first().innerText();
  ok(text.includes('syslog:a') && text.includes('600') && /2 of \d+ tried/.test(text) && text.includes('Values carry a port'), `per source: events/min, keys that name senders, early flags (${text.replace(/\s+/g, ' ').slice(0, 200)})`);
  ok(await btn(p, 'Next').isDisabled(), 'Next is disabled at 30 s with every source at 1 slot (listenReady false)');
  ok(await btn(p, 'Previous').count() === 1 && await btn(p, 'Cancel').count() === 1, 'the footer has Previous, Cancel and Next');
  await p.evaluate(() => { globalThis.__SLOTS = 2; });
  await p.locator('.setup-listen-bar').getByRole('button', { name: 'Refresh', exact: true }).click();
  await p.waitForFunction(() => globalThis.__JOBS.length === 2, null, { timeout: 5000 });
  await p.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Next'); return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'; }, null, { timeout: 5000 });
  ok(true, 'Refresh runs the probe again; Next opens once every source has 2 slots');
  await btn(p, 'Listen 10 min more').click();
  const dlg = p.getByRole('dialog');
  await dlg.waitFor({ timeout: 5000 });
  const dt = await dlg.innerText();
  ok(/Listen 10 min more\?/.test(dt) && dt.includes('prod-us') && dt.includes('PULSE_PROBE_UNTIL'), 'Listen 10 min more asks first, naming the groups and the variable');
  ok((await p.evaluate(() => globalThis.__WRITES)).length === 0, 'asking writes nothing');
  await dlg.getByRole('button', { name: 'Cancel', exact: true }).click();
  await dlg.waitFor({ state: 'hidden', timeout: 5000 });
  ok((await p.evaluate(() => globalThis.__WRITES)).length === 0, 'Cancel writes nothing (no PATCH, no commit, no deploy)');
  await p.close();

  const n = await browser.newPage();
  n.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await n.goto(`file://${join(dir, 'none.html')}`);
  const row = n.getByRole('row').filter({ has: n.getByText('prod-us', { exact: true }) });
  await row.getByRole('checkbox').waitFor({ timeout: 15000 });
  if (!(await row.getByRole('checkbox').isChecked())) await row.getByRole('checkbox').click({ force: true });
  await btn(n, 'Next').click();
  await n.getByText('Pulse measures every sender key for a few minutes', { exact: true }).waitFor({ timeout: 15000 });
  const start = btn(n, 'Start listening…');
  await start.waitFor({ timeout: 10000 });
  ok(await btn(n, 'Next').isDisabled(), 'with no listen window, Next is disabled');
  ok(await n.evaluate(() => globalThis.__JOBS.length) === 0, 'with no listen window, no search runs');
  await start.click();
  const d2 = n.getByRole('dialog');
  await d2.waitFor({ timeout: 5000 });
  const t2 = await d2.innerText();
  ok(/Listen on 1 worker group\?/.test(t2) && t2.includes('prod-us') && /No saved search, alert or roll call/.test(t2), 'Start listening asks first, naming the group and what is not deployed');
  await d2.getByRole('button', { name: 'Cancel', exact: true }).click();
  await d2.waitFor({ state: 'hidden', timeout: 5000 });
  ok((await n.evaluate(() => globalThis.__WRITES)).length === 0, 'canceling the Listen plan writes nothing');
  await n.close();

  const e = await browser.newPage();
  e.on('pageerror', (er) => console.log('PAGEERROR', er.message));
  await e.goto(`file://${join(dir, 'ended.html')}`);
  await e.getByText(/^Listened on prod-us from \d\d:\d\d to \d\d:\d\d UTC\. Listening has stopped\.$/).waitFor({ timeout: 15000 });
  const again = btn(e, 'Start listening…');
  await again.waitFor({ timeout: 10000 });
  ok(true, 'an ended window in KV setup/listen offers Start listening…');
  ok(await btn(e, 'Listen 10 min more').count() === 0, 'an ended window offers no Listen 10 min more (its end + 10 min is already past)');
  await again.click();
  const d3 = e.getByRole('dialog');
  await d3.waitFor({ timeout: 5000 });
  const t3 = await d3.innerText();
  ok(/Listen on 1 worker group\?/.test(t3) && t3.includes('prod-us') && /5 minutes/.test(t3) && /No saved search, alert or roll call/.test(t3), 'starting again asks first, naming the group and the new 5-minute window');
  await d3.getByRole('button', { name: 'Cancel', exact: true }).click();
  await d3.waitFor({ state: 'hidden', timeout: 5000 });
  ok((await e.evaluate(() => globalThis.__WRITES)).length === 0, 'canceling writes nothing');
  await e.close();
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fail ? `test-setup-listen: ${fail} failure(s)` : 'test-setup-listen: all passed');
process.exit(fail ? 1 : 0);
