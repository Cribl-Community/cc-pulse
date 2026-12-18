// Spec 085 F5 (AC4): the Remove Pulse Section and its confirmation Modal in Settings → General.
// Renders the real Settings page (/settings/general) in Chromium with every request recorded, and the scan answered
// from scripts/fixtures/085/org-scan.json. Only usePulse and the 043 version line are faked.
// Run: node scripts/test-remove-ui.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright, PLAYWRIGHT_HELP } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const fx = JSON.parse(read('scripts/fixtures/085/org-scan.json'));
// The worker groups (no fleets, no search group): default_search is the Search row's Where, not a group.
const GROUPS = fx.reads['/master/groups'].items.filter((g) => !g.isFleet && g.type !== 'lake_search').map((g) => g.id);

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

/* ---------- static: mount position, no effect reads, Capra + tokens only ---------- */
const ui = read('src/components/RemovePulse.tsx');
const view = read('src/lib/removeView.ts');
const settingsSrc = read('src/pages/Settings.tsx');
const general = settingsSrc.slice(settingsSrc.indexOf('function General('));
const save = general.indexOf('Save settings'), mount = general.indexOf('<RemovePulse'), end = general.indexOf('</Page>');
ok(save > 0 && mount > save && mount < end && !/<Section\b/.test(general.slice(mount + 1, end)), 'RemovePulse is the last Section of General, below Save settings');
ok(!/useEffect|useLayoutEffect|useMountedLoad/.test(ui), 'RemovePulse.tsx has no effect (nothing is read on mount)');
ok(/onClick=\{\(\) => void start\(\)\}/.test(ui) && /scanRemoval\(/.test(ui), 'the scan runs from the Remove Pulse… click');
ok(!/#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|style=\{/.test(ui + view), 'no hard-coded colours or inline styles in the Modal');
const imports = [...ui.matchAll(/from '([^']+)'/g)].map((m) => m[1]).filter((m) => !m.startsWith('.'));
ok(imports.every((m) => m === 'react' || m === '@capra/core'), `only react and @capra/core packages (${imports.join(', ')})`);

const pwPath = findPlaywright();
ok(!!pwPath, pwPath ? 'Playwright is available' : PLAYWRIGHT_HELP);
if (!pwPath) process.exit(1);
const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);

const STATE = `
export * from ${JSON.stringify(join(root, 'src/state.tsx'))};
import { useState } from 'react';
export function usePulse() {
  const [settings, setSettings] = useState(globalThis.__PULSE.settings);
  const [ai, setAi] = useState({ provider: 'cribl', model: '' });
  return { ...globalThis.__PULSE, settings, setSettings, ai, setAi };
}`;
const DEPLOY_STATUS = `export function useDeployStatus() { return null; }
export function readSwitchReview() { return Promise.resolve(null); }`;
const VERSION_LINE = `export function VersionLine() { return null; }`;

async function bundle(dir) {
  const entry = join(dir, 'entry.tsx');
  writeFileSync(entry, `
import { createElement as h, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { Settings } from ${JSON.stringify(join(root, 'src/pages/Settings.tsx'))};
import { removePlan, scanRemoval } from ${JSON.stringify(join(root, 'src/lib/remove.ts'))};
import { removeRows } from ${JSON.stringify(join(root, 'src/lib/removeView.ts'))};
globalThis.__T = { removePlan, scanRemoval, removeRows };
createRoot(document.getElementById('root')).render(
  h(MemoryRouter, { initialEntries: ['/settings/general'] },
    h(Suspense, { fallback: 'loading' }, h(Routes, null, h(Route, { path: '/settings/:tab', element: h(Settings) })))));
`);
  const fakes = { state: STATE, deployStatusHook: DEPLOY_STATUS, deployStatus: VERSION_LINE };
  await build({
    entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', outfile: join(dir, 'app.js'), logLevel: 'error', jsx: 'automatic',
    loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.woff': 'empty', '.woff2': 'empty', '.ttf': 'empty', '.md': 'text' },
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"production","BASE_URL":"/"}',
    },
    plugins: [{
      name: 'fakes',
      setup(b) {
        const inSrc = (args) => args.importer.startsWith(join(root, 'src'));
        b.onResolve({ filter: /\/state$/ }, (args) => (inSrc(args) ? { path: 'state', namespace: 'fake' } : undefined));
        b.onResolve({ filter: /\/useDeployStatus$/ }, (args) => (args.importer.endsWith('Settings.tsx') ? { path: 'deployStatusHook', namespace: 'fake' } : undefined));
        b.onResolve({ filter: /\/DeployStatus$/ }, (args) => (args.importer.endsWith('Settings.tsx') ? { path: 'deployStatus', namespace: 'fake' } : undefined));
        b.onLoad({ filter: /.*/, namespace: 'fake' }, (args) => ({ loader: 'js', resolveDir: root, contents: fakes[args.path] }));
      },
    }],
  });
}

const settings = {
  dataset: fx.settings.dataset, destination: fx.settings.destination, routeFilter: 'true', rollup: 'auto', refresh: '5m', searchLoad: 'standard',
  notify: { targets: [], email: '', routes: [] },
  learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h', GRACE_S: 0, LAG_MAX: 900, FUTURE_S: 300, VOL_MIN: 0.3, SRC_MIN: 3, SRC_PCT: 0.5 },
};

function page(dir, demo) {
  const pulse = { settings, demo, deployments: fx.deployed.map((group) => ({ group })), rollupVerdict: null, fleet: [] };
  writeFileSync(join(dir, `${demo ? 'demo' : 'live'}.html`), `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>
<script>window.CRIBL_API_URL = 'https://leader.example/api/v1'; window.CRIBL_BASE_PATH = '/app-ui/pulse';
globalThis.__PULSE = ${JSON.stringify(pulse)}; globalThis.__READS = ${JSON.stringify(fx.reads)}; globalThis.__FETCHES = [];
window.fetch = (u, o) => {
  const url = String(u), method = (o && o.method) || 'GET';
  globalThis.__FETCHES.push([url, method]);
  const path = url.replace('https://leader.example/api/v1', '').split('?')[0];
  const body = method === 'GET' ? globalThis.__READS[path] : undefined;
  return Promise.resolve(body === undefined
    ? new Response('{"message":"not found"}', { status: 404 })
    : new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }));
};</script>
<script src="app.js"></script></body></html>`);
}

const fetches = (p) => p.evaluate(() => globalThis.__FETCHES.slice());
const writesOf = (list) => list.filter(([, m]) => m !== 'GET');
/** The cell texts of the What is removed table. */
const cells = (p) => p.evaluate(() => [...document.querySelectorAll('[aria-label="What is removed"] [role="rowheader"], [aria-label="What is removed"] [role="gridcell"], [aria-label="What is removed"] td, [aria-label="What is removed"] th')]
  .map((c) => (c.textContent || '').trim()));

async function open(browser, dir, demo) {
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  await p.goto(`file://${join(dir, demo ? 'demo.html' : 'live.html')}`);
  await p.getByRole('button', { name: 'Save settings' }).waitFor({ timeout: 15000 });
  await p.getByRole('button', { name: 'Remove Pulse…' }).waitFor({ timeout: 5000 });
  return { p, errors };
}

async function live(browser, dir) {
  const { p, errors } = await open(browser, dir, false);
  await p.waitForTimeout(300);
  const before = await fetches(p);
  ok(before.filter(([, m]) => m === 'GET').length === 0, `opening Settings → General issues no GET (${JSON.stringify(before)})`);
  ok(before.length === 0, 'opening Settings → General sends no request at all');
  ok(await p.getByText('Remove Pulse', { exact: true }).count() > 0, 'the Section is titled Remove Pulse');
  const order = await p.evaluate(() => {
    const all = [...document.querySelectorAll('button')];
    return all.findIndex((b) => b.textContent === 'Save settings') < all.findIndex((b) => b.textContent === 'Remove Pulse…');
  });
  ok(order, 'Remove Pulse… comes after Save settings on the page');

  await p.getByRole('button', { name: 'Remove Pulse…' }).click();
  const dialog = p.getByRole('dialog');
  await dialog.getByText('Remove Pulse from this environment?').waitFor({ timeout: 10000 });
  ok(true, "clicking Remove Pulse… opens the Modal 'Remove Pulse from this environment?'");
  const after = await fetches(p);
  const gets = after.filter(([, m]) => m === 'GET').map(([u]) => u.replace('https://leader.example/api/v1', ''));
  for (const path of ['/master/groups', '/m/g1/routes/default', '/m/g1/packs', '/m/g1/system/outputs', '/m/default_search/search/saved', '/m/default_search/notifications', '/m/default_search/system/lookups']) {
    ok(gets.includes(path), `the click reads ${path}`);
  }
  ok(writesOf(after).length === 0, `the scan sends only GETs (${JSON.stringify(writesOf(after))})`);

  for (const t of ['Where', 'What is removed', 'Review every object', 'Left in place']) ok(await dialog.getByText(t, { exact: true }).count() > 0, `the Modal shows ${t}`);
  ok(await dialog.getByText(/Backups…/).count() > 0 && await dialog.getByText(/Setup/).count() > 0, 'the warning Alert names Setup and Backups…');
  ok(await dialog.getByRole('checkbox', { name: 'Search' }).isChecked() && await dialog.getByRole('checkbox', { name: 'Stream' }).isChecked(), 'Search and Stream are both ticked');
  const c0 = await cells(p);
  ok(c0.includes('default_search') && c0.includes('g1'), `the table has default_search and group rows (${JSON.stringify([...new Set(c0)].slice(0, 8))})`);

  const remove = dialog.getByRole('button', { name: 'Remove', exact: true });
  const input = dialog.getByLabel('Type remove pulse to confirm');
  ok(await remove.isDisabled(), 'Remove is disabled with empty text');
  await input.fill('remove');
  ok(await remove.isDisabled(), 'Remove is disabled with partial text "remove"');
  await input.fill('Remove Pulse');
  ok(await remove.isDisabled(), 'Remove is disabled with "Remove Pulse" (exact text only)');
  await input.fill('remove pulse');
  ok(await remove.isEnabled(), 'Remove is enabled once the input reads "remove pulse"');

  await dialog.getByRole('checkbox', { name: 'Stream' }).setChecked(false, { force: true });
  const c1 = await cells(p);
  ok(c1.includes('default_search') && !c1.some((c) => GROUPS.includes(c)), `unticking Stream leaves no group row in the table (${JSON.stringify([...new Set(c1)])})`);
  const lanes = await p.evaluate(async () => {
    const r = { get: async (path) => { const v = globalThis.__READS[path]; if (v === undefined) throw new Error(`404 ${path}`); return v; }, deployed: async () => globalThis.__PULSE.deployments.map((d) => d.group) };
    const scan = await globalThis.__T.scanRemoval(r, globalThis.__PULSE.settings);
    const lane = (s) => s.id.split('/')[0];
    return { off: [...new Set(globalThis.__T.removePlan(scan, { search: true, stream: false }).map(lane))], on: [...new Set(globalThis.__T.removePlan(scan, { search: true, stream: true }).map(lane))] };
  });
  ok(lanes.off.length === 1 && lanes.off[0] === 'search', `removePlan without Stream has no group lane (${JSON.stringify(lanes.off)})`);
  ok(lanes.on.some((l) => GROUPS.includes(l)), `removePlan with Stream has group lanes (${JSON.stringify(lanes.on)})`);
  await dialog.getByRole('checkbox', { name: 'Stream' }).setChecked(true, { force: true });

  await p.evaluate(() => document.body.classList.add('dark'));
  ok(await dialog.getByText('Remove Pulse from this environment?').isVisible(), 'the Modal still renders with the dark theme class on body');
  await p.evaluate(() => document.body.classList.remove('dark'));

  const n = (await fetches(p)).length;
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await p.getByRole('dialog').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  ok(await p.getByRole('dialog').count() === 0, 'Cancel closes the Modal');
  await p.waitForTimeout(300);
  const fin = await fetches(p);
  ok(fin.length === n, 'Cancel sends no request');
  ok(writesOf(fin).length === 0, `zero PUT/POST/PATCH/DELETE requests recorded (${JSON.stringify(writesOf(fin))})`);
  ok(errors.length === 0, `no page errors (${errors.join(' | ')})`);
  await p.close();
}

async function demo(browser, dir) {
  const { p, errors } = await open(browser, dir, true);
  await p.getByRole('button', { name: 'Remove Pulse…' }).click();
  const dialog = p.getByRole('dialog');
  await dialog.getByText('Remove Pulse from this environment?').waitFor({ timeout: 10000 });
  ok(true, 'demo: the Modal opens');
  const c = await cells(p);
  ok(['prod-eu', 'prod-us'].every((g) => c.includes(g)) && c.includes('default_search'), `demo: the table shows the demo fleet (${JSON.stringify([...new Set(c)])})`);
  const remove = dialog.getByRole('button', { name: 'Remove', exact: true });
  await dialog.getByLabel('Type remove pulse to confirm').fill('remove pulse');
  ok(await remove.isDisabled(), 'demo: Remove stays disabled after typing "remove pulse"');
  await remove.click({ force: true }).catch(() => {});
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await p.waitForTimeout(200);
  ok((await fetches(p)).length === 0, 'demo: no request is sent at all');
  ok(errors.length === 0, `demo: no page errors (${errors.join(' | ')})`);
  await p.close();
}

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-remove-ui-'));
const browser = await chromium.launch({ headless: true });
try {
  await bundle(dir);
  page(dir, false);
  page(dir, true);
  await live(browser, dir);
  await demo(browser, dir);
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? `test-remove-ui: ${fail} failure(s)` : 'test-remove-ui: all passed');
process.exit(fail ? 1 : 0);
