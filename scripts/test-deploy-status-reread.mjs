// R10: the deploy status (deployments/search, the saved searches) is read on mount and again each time the page
// bumps `reads` (Setup: after a run or Retry, a restore, Replace edits, Refresh; Overview: Refresh). Before the fix it
// was read once per mount, so after Deploy everything the upgrade banner, "k changes waiting" and the "Two search
// loads are running" alert stayed on screen. A re-render that does not bump `reads` reads nothing (no timer).
// Run: node scripts/test-deploy-status-reread.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

/* 1 · the pages bump `reads` where the status can have changed (source) */
const setup = noComments(readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8'));
const overview = noComments(readFileSync(join(root, 'src/pages/Overview.tsx'), 'utf8'));
const hook = noComments(readFileSync(join(root, 'src/components/useDeployStatus.ts'), 'utf8'));
ok(/useDeployStatus\(\{[^}]*reads: statusReads[^}]*\}\)/.test(setup), 'Setup passes its re-read counter to useDeployStatus');
ok(/onDone=\{\(\) => \{ rereadStatus\(\); void refresh\(\); \}\} onSettle=\{reloadRows\}/.test(setup), 'Setup: a settled run or Retry (onDone, before onSettle) reads the status again');
ok(/function reloadAll\(\) \{\s*rereadStatus\(\);/.test(setup), 'Setup: Refresh (and Replace edits, which calls reloadAll) reads the status again');
ok(/<BackupsDrawer [^\n]*onDone=\{\(\) => \{ rereadStatus\(\); void refresh\(\); \}\}/.test(setup), 'Setup: a restore reads the status again');
ok(/useDeployStatus\(\{[^}]*reads: statusReads[^}]*\}\)/.test(overview) && /onRefresh=\{refreshAll\}/.test(overview)
  && /const refreshAll = \(\) => \{ setStatusReads\(\(n\) => n \+ 1\); void refresh\(\); \};/.test(overview), 'Overview: Refresh reads the status again');
ok(/\[demo, saved, readGroups, reads\]/.test(hook) && !/setInterval|setTimeout/.test(hook), 'the hook reads again when `reads` changes, never on a timer');

/* 2 · the hook in a browser: deploy, bump, the line / banner / mixed alert follow what is deployed */
const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath) process.exit(fail ? 1 : 0);

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-deploy-reread-'));
const entry = join(dir, 'entry.tsx');
const out = join(dir, 'app.js');
writeFileSync(entry, `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useDeployStatus } from ${JSON.stringify(join(root, 'src/components/useDeployStatus.ts'))};

const settings = globalThis.__org.settings;
const NO_GROUPS = [];
function App() {
  const [reads, setReads] = useState(0);
  const [other, setOther] = useState(0);
  const st = useDeployStatus({ settings, records: [], groups: NO_GROUPS, reads });
  return h('div', null,
    h('p', { id: 'line' }, st ? st.line : 'loading'),
    h('p', { id: 'banner' }, st ? (st.banner ? st.banner.text : 'none') : 'loading'),
    h('p', { id: 'mixed' }, st ? (st.mixed ? st.mixed.join('+') : 'none') : 'loading'),
    h('p', { id: 'other' }, String(other)),
    h('button', { id: 'rerender', onClick: () => setOther((n) => n + 1) }, 'rerender'),
    h('button', { id: 'reread', onClick: () => setReads((n) => n + 1) }, 'reread'));
}
createRoot(document.getElementById('root')).render(h(App));
`);

try {
  await build({
    entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', outfile: out, logLevel: 'error', jsx: 'automatic',
    loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.woff': 'empty', '.woff2': 'empty', '.ttf': 'empty' },
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
      __APP_ID__: JSON.stringify(pkg.name), __APP_VERSION__: JSON.stringify(pkg.version),
    },
  });
} catch (e) {
  rmSync(dir, { recursive: true, force: true });
  throw e;
}

const learning = { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 };
const settings = { dataset: 'pulse_metrics', destination: 'pulse_lake', rollup: 'off', learning, searchLoad: 'standard',
  notify: { targets: ['system_notifications'], email: '', routes: [] }, rollCall: { hour: 7, tz: 'UTC', allClear: false } };
const manifest = (app) => ({ app, at: '2026-11-01T00:00:00Z', load: 'standard', rollCall: null, dataset: 'pulse_metrics', rollupMode: 'raw', settings, objects: [] });
const before = {
  manifest: manifest('0.2.11'),
  saved: [
    { id: 'pulse_state', schedule: { enabled: true, cronSchedule: '*/5 * * * *' } },
    { id: 'pulse_roll_call', schedule: { enabled: true, cronSchedule: '0 7 * * *' } },
  ],
};
const after = { manifest: manifest(pkg.version), saved: [before.saved[0]] };

writeFileSync(join(dir, 'index.html'), `<!doctype html><html><body><div id="root"></div>
<script>
globalThis.__org = { settings: ${JSON.stringify(settings)}, state: ${JSON.stringify(before)}, calls: [] };
window.CRIBL_BASE_PATH = '/app-ui/pulse';
window.CRIBL_API_URL = 'http://pulse.test/api/v1';
window.fetch = async (url, init) => {
  const path = String(url).replace('http://pulse.test/api/v1', '');
  const method = ((init && init.method) || 'GET').toUpperCase();
  globalThis.__org.calls.push(method + ' ' + path);
  const s = globalThis.__org.state;
  if (path === '/kvstore/deployments/search') return new Response(JSON.stringify(s.manifest), { status: 200 });
  if (path === '/m/default_search/search/saved') return new Response(JSON.stringify({ items: s.saved }), { status: 200 });
  return new Response('{"message":"not here"}', { status: 404 });
};
</script>
<script src="app.js"></script></body></html>`);

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
const text = (page, id) => page.evaluate((x) => document.getElementById(x)?.textContent ?? '', id);
const reads = (page) => page.evaluate(() => globalThis.__org.calls.filter((c) => c === 'GET /kvstore/deployments/search').length);
const writes = (page) => page.evaluate(() => globalThis.__org.calls.filter((c) => !c.startsWith('GET ')).length);
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  await page.goto(`file://${join(dir, 'index.html')}`);
  await page.waitForFunction(() => document.getElementById('line')?.textContent !== 'loading', null, { timeout: 15000 });
  const banner0 = await text(page, 'banner');
  ok(/deployed: 0\.2\.11/.test(banner0), `on mount: the upgrade banner from 0.2.11 (${banner0.slice(0, 70)}…)`);
  ok((await text(page, 'mixed')) === 'Economy · once a day+Every 5 minutes (experimental)', 'on mount: two search loads are running');
  ok((await reads(page)) === 1, 'on mount: deployments/search read once');

  // A re-render that does not bump `reads` reads nothing.
  await page.click('#rerender');
  await page.waitForFunction(() => document.getElementById('other')?.textContent === '1');
  ok((await reads(page)) === 1, 'a re-render without a bump reads nothing again');

  // Deploy everything happens (the org now holds what this version wrote), then the page bumps `reads`.
  await page.evaluate((s) => { globalThis.__org.state = s; }, after);
  await page.click('#reread');
  await page.waitForFunction(() => document.getElementById('banner')?.textContent === 'none', null, { timeout: 10000 });
  ok(true, 'after the run: the upgrade banner is gone');
  ok((await text(page, 'mixed')) === 'none', 'after the run: the mixed-load alert is gone');
  ok((await reads(page)) === 2, 'the bump read deployments/search once more');
  ok((await writes(page)) === 0, 'the re-read never writes');
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? `test-deploy-status-reread: ${fail} failure(s)` : 'test-deploy-status-reread: all passed');
process.exit(fail ? 1 : 0);
