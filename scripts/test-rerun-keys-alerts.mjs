// Spec 089 F6: a re-run's Sender keys (D7) and Set up alerts (D8) steps.
// Run: node scripts/test-rerun-keys-alerts.mjs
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

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-rerun-keys-alerts-'));
const esb = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, src), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(dir, out)}`, '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
esb('src/lib/demo.ts', 'demo.mjs');
esb('src/lib/keyProbe.ts', 'probe.mjs');
esb('src/lib/keysStep.ts', 'keys.mjs');
const Demo = await import(join(dir, 'demo.mjs'));
const P = await import(join(dir, 'probe.mjs'));
const K = await import(join(dir, 'keys.mjs'));

/* ── Fixture: one demo source whose key today is not the recommendation ── */
const all = Demo.probeResult();
const pickSource = () => {
  for (const t of all.totals) {
    const one = (l) => l.filter((r) => r.input === t.input && r.worker_group === t.worker_group);
    const base = { rows: one(all.rows), totals: one(all.totals), keyTotals: one(all.keyTotals), names: one(all.names) };
    const first = P.sourceKeys(base.rows, base.totals, {}, base.names, true, { keyTotals: base.keyTotals })[0];
    if (!first?.recommended) continue;
    for (const o of first.options) {
      if (o.rule === first.recommended) continue;
      const cur = { [`${t.worker_group}/${t.input}`]: o.rule };
      const again = P.sourceKeys(base.rows, base.totals, cur, base.names, true, { keyTotals: base.keyTotals })[0];
      if (again?.recommended && again.recommended !== o.rule && again.used === o.rule) return { ...base, src: again, group: t.worker_group, input: t.input, used: o.rule, rec: again.recommended };
    }
  }
  return null;
};
const fx = pickSource();
ok(!!fx, 'the demo probe has a source whose key today is not the recommendation');
if (!fx) { rmSync(dir, { recursive: true, force: true }); process.exit(1); }
const NOTE = `Today Pulse uses \`${fx.used}\`. Pick \`${fx.rec}\` to switch.`;
ok(K.rerunNote(fx.src) === NOTE, 'rerunNote names today\'s key and the recommendation');
ok(K.chosenKeys([fx.src], {}, true)[`${fx.group}/${fx.input}`] === fx.used && K.chosenKeys([fx.src], {})[`${fx.group}/${fx.input}`] === fx.rec,
  'chosenKeys: today\'s key in a re-run, the recommendation on a first run');

/* ── Wiring ── */
const setupSrc = strip(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'));
const keysSrc = strip(readFileSync(join(root, 'src/components/SetupKeys.tsx'), 'utf8'));
ok(/chosenKeys\(keysState\.sources, keyPicks, !!rerun\)/.test(setupSrc) && /onState=\{setKeysState\} onDetails=\{setDetailSrc\} rerun=\{!!rerun\}/.test(setupSrc), 'Setup passes the re-run to chosenKeys and SetupKeys');
ok(/picks\[id\] \?\? preselected\(s, !!rerun\)/.test(keysSrc) && /chosenKeys\(sources, picks, !!rerun\)/.test(keysSrc), 'SetupKeys preselects with preselected(s, rerun)');
ok(/rerun \? \[verdictText\(s\), rerunNote\(s\)\]/.test(keysSrc), 'the verdict gains rerunNote at the end, in a re-run only');
const searchView = setupSrc.slice(setupSrc.indexOf("{view === 'search' && <>"), setupSrc.indexOf('<Alerts bare'));
ok(searchView.length > 0 && /<SetupAlerts settings=\{settings\}/.test(searchView) && !/rerun/.test(searchView),
  'Set up alerts reads the same settings in a re-run as the Search tab does (no re-run branch)');

/* ── Browser pass ── */
const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) { rmSync(dir, { recursive: true, force: true }); process.exit(1); }

writeFileSync(join(dir, 'entry.tsx'), `
import { createElement as h, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Setup } from ${JSON.stringify(join(root, 'src/pages/Setup.tsx'))};
import { SetupKeys } from ${JSON.stringify(join(root, 'src/components/SetupKeys.tsx'))};
import { DEFAULT_SETTINGS } from ${JSON.stringify(join(root, 'src/lib/settings.ts'))};
const nowS = Math.floor(Date.now() / 1000);
const keys = () => h(SetupKeys, { demo: false, rerun: globalThis.__RERUN, writeRules: true, extraRules: {}, onExtraRules: () => {}, settings: DEFAULT_SETTINGS,
  win: { startS: nowS - 300, endS: nowS + 300 }, onWin: () => {}, readWin: () => Promise.resolve(null), groups: [${JSON.stringify(fx.group)}],
  picks: {}, onPick: () => {}, onState: () => {}, nav: () => null });
createRoot(document.getElementById('root')).render(
  h(MemoryRouter, { initialEntries: [globalThis.__VIEW || '/'] }, h(Suspense, { fallback: 'loading' }, globalThis.__MODE === 'keys' ? h(keys) : h(Setup))));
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
const tag = (part) => (r) => ({ ...r, part });
const searchRows = [...fx.rows.map(tag('probe')), ...fx.totals.map(tag('totals')), ...fx.keyTotals.map(tag('keytotals')), ...fx.names.map(tag('names'))];
const KEYS_API = `export function runSearch() { return Promise.resolve(${JSON.stringify(searchRows)}); }`;
const KEYS_DEPLOY = `export function loadKeys(g) { return Promise.resolve(g === ${JSON.stringify(fx.group)} ? { ${JSON.stringify(fx.input)}: ${JSON.stringify(fx.used)} } : {}); }`;
const stub = (name) => name === 'Alerts' ? 'export function Alerts(p) { globalThis.__ALERTS = { bare: !!p.bare }; return null; }'
  : 'export function HealthSection() { return null; } export function HealthSummary() { return null; }';
await build({
  entryPoints: [join(dir, 'entry.tsx')], bundle: true, format: 'iife', platform: 'browser', outfile: join(dir, 'app.js'), logLevel: 'error', jsx: 'automatic',
  loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.woff': 'empty', '.woff2': 'empty', '.ttf': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}' },
  plugins: [{
    name: 'fakes',
    setup(b) {
      const setup = (args) => args.importer.endsWith('Setup.tsx');
      const keys = (args) => args.importer.endsWith('SetupKeys.tsx');
      b.onResolve({ filter: /\/(Alerts|HealthSection)$/ }, (args) => (setup(args) ? { path: args.path.split('/').pop(), namespace: 'stub' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ loader: 'js', contents: stub(args.path) }));
      b.onResolve({ filter: /\/api$/ }, (args) => (setup(args) ? { path: 'api', namespace: 'fake' } : keys(args) ? { path: 'keysapi', namespace: 'fake' } : undefined));
      b.onResolve({ filter: /\/deploy$/ }, (args) => (keys(args) ? { path: 'keysdeploy', namespace: 'fake' } : undefined));
      b.onResolve({ filter: /\/state$/ }, (args) => (setup(args) ? { path: 'state', namespace: 'fake' } : undefined));
      b.onLoad({ filter: /.*/, namespace: 'fake' }, (args) => ({ loader: 'js', resolveDir: root,
        contents: { api: API, keysapi: KEYS_API, keysdeploy: KEYS_DEPLOY, state: 'export function usePulse() { return globalThis.__PULSE; }' }[args.path] }));
    },
  }],
});

const LEARN = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const settings = { dataset: 'pulse_metrics_pq', destination: 'pulse_lake_pq', routeFilter: 'true', learning: LEARN, rollup: 'off', refresh: '5m',
  notify: { targets: ['slack_noc'], email: 'noc@example.com', routes: [], quietM: 30 }, searchLoad: 'sixhourly', searchLoadChosenAt: '2026-01-01T00:00:00.000Z',
  rollCall: { hour: 7, minute: 0, tz: 'UTC', allClear: false } };
const rec = { group: 'prod-us', inputs: ['syslog:a'], filter: 'true', at: '2026-12-01T00:00:00.000Z', pack: '1.6.0' };
const page = (mode, rerun) => `<!doctype html><html><body><div id="root"></div>
<script>
globalThis.__MODE = ${JSON.stringify(mode)}; globalThis.__RERUN = ${rerun}; globalThis.__VIEW = '/?view=search';
window.CRIBL_BASE_PATH = '/app-ui/pulse'; window.CRIBL_API_URL = 'http://cribl.test/api/v1';
globalThis.__API = ${JSON.stringify({ groups: [{ id: 'prod-us', workerCount: 2 }], inputs: { 'prod-us': [{ id: 'a', type: 'syslog' }] }, kv: { 'deployments/prod-us': rec } })};
globalThis.__PULSE = ${JSON.stringify({ settings, fleet: [], deployments: [rec], newestDeployment: rec, run: rerun ? { rerun: true, startedAt: Date.now() } : null, runLoaded: true })};
globalThis.__PULSE.refresh = () => Promise.resolve(); globalThis.__PULSE.startRerun = () => {}; globalThis.__PULSE.endRerun = () => {};
globalThis.__PULSE.setSettings = (s) => { globalThis.__WRITES.push('setSettings'); };
globalThis.__WRITES = [];
window.fetch = async (input, init) => {
  const u = String(input); const m = ((init && init.method) || 'GET').toUpperCase();
  if (m !== 'GET') globalThis.__WRITES.push(m + ' ' + u);
  return new Response(JSON.stringify({ items: [] }), { status: 200 });
};
</script>
<script src="app.js"></script></body></html>`;
writeFileSync(join(dir, 'keys-rerun.html'), page('keys', true));
writeFileSync(join(dir, 'keys-first.html'), page('keys', false));
writeFileSync(join(dir, 'alerts-rerun.html'), page('setup', true));

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
try {
  const keysPage = async (file) => {
    const p = await browser.newPage();
    p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
    await p.goto(`file://${join(dir, file)}`);
    await p.getByRole('radio', { name: `Use ${fx.rec} for ${fx.input}`, exact: true }).waitFor({ state: 'attached', timeout: 15000 });
    const radio = (rule) => p.getByRole('radio', { name: `Use ${rule} for ${fx.input}`, exact: true });
    const row = (rule) => p.getByRole('row').filter({ has: p.getByText(rule, { exact: true }) }).first();
    return { p, used: await radio(fx.used).isChecked(), rec: await radio(fx.rec).isChecked(), recRow: await row(fx.rec).innerText(), text: await p.locator('body').innerText() };
  };
  const r = await keysPage('keys-rerun.html');
  ok(r.used && !r.rec, `in a re-run the selected key is today's key (${fx.used}), not the recommendation (${fx.rec})`);
  ok(/Recommended/.test(r.recRow), `the recommended row keeps its Recommended note (${r.recRow.replace(/\s+/g, ' ')})`);
  const verdict = r.text.split('\n').find((l) => l.startsWith('Recommended: `')) ?? '';
  ok(verdict.endsWith(NOTE), `the verdict ends with the re-run note (${verdict})`);
  ok((await r.p.evaluate(() => globalThis.__WRITES)).length === 0, 'the Sender keys step writes nothing');
  await r.p.close();

  const f = await keysPage('keys-first.html');
  ok(f.rec && !f.used, 'on a first run the recommendation is preselected');
  ok(!f.text.includes('Today Pulse uses'), 'on a first run no re-run note shows');
  await f.p.close();

  const a = await browser.newPage();
  a.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await a.goto(`file://${join(dir, 'alerts-rerun.html')}`);
  await a.getByText('Cribl Search alerts', { exact: true }).waitFor({ timeout: 15000 });
  await a.waitForTimeout(500);
  const card = await a.locator('.setup-alerts-card').innerText();
  ok(/Notify slack_noc, email noc@example\.com/.test(card) && /Refresh period: Every 6 hours/.test(card),
    `in a re-run Set up alerts shows the deployed channels, email and refresh period (${card.replace(/\s+/g, ' ').slice(0, 200)})`);
  ok((await a.evaluate(() => globalThis.__ALERTS))?.bare === true, 'it hosts the Search tab body (channels, email, quiet period) from the same settings');
  ok((await a.evaluate(() => globalThis.__WRITES)).length === 0, 'opening Set up alerts in a re-run writes nothing before Deploy');
  await a.close();
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(fail ? `test-rerun-keys-alerts: ${fail} failure(s)` : 'test-rerun-keys-alerts: all passed');
process.exit(fail ? 1 : 0);
