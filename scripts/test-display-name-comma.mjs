// T3: a display name with a comma is split into two senders by the alert lists.
// Refuse it everywhere a name is saved. Do not change the KQL. saveAssetInfo also
// refuses a name longer than 80 characters (it used to trim and store it).
// Run: node scripts/test-display-name-comma.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-comma-'));
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const define = {
  'import.meta.env.BASE_URL': '"/"',
  'import.meta.env.DEV': 'false',
  __APP_ID__: JSON.stringify(pkg.name),
  __APP_VERSION__: JSON.stringify(pkg.version),
};
const bundle = async (src, tag) => {
  const out = join(tmp, `${tag}.mjs`);
  await build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent', define });
  return import(out);
};

const N = await bundle('src/lib/senderNames.ts', 'names');
const I = await bundle('src/lib/inventory.ts', 'inventory');

const commaCsv = ['10.1.2.3,Paris, DC2', '10.1.2.4,fw-ok', '10.1.2.5,"Paris, DC2"', 'ghost,,'].join('\n');
const parsed = N.parseNamesCsv(commaCsv, {}, [{ asset: '10.1.2.4', input: 'syslog:s' }]);
ok(eq(parsed.rows, [{ asset: '10.1.2.4', name: 'fw-ok', notSeen: false }]), 'a comma in the display name is not a row');
const reasons = Object.fromEntries(parsed.errors.map((e) => [e.line, e.reason]));
ok(reasons[1] === 'comma' && reasons[3] === 'comma' && reasons[4] === 'comma', `comma lines use reason 'comma' (got ${JSON.stringify(reasons)})`);
ok(!parsed.rows.some((r) => r.name.includes(',')), 'no saved row contains a comma');

const mixed = N.parseNamesCsv(['received,name', '10.1.2.3,', 'nocomma', `x,${'y'.repeat(81)}`, '10.1.2.5,fw-01', '10.1.2.6,fw-01'].join('\n'), {}, [{ asset: '10.1.2.5', input: 'syslog:s' }, { asset: '10.1.2.6', input: 'syslog:s' }]);
const mixedReasons = Object.fromEntries(mixed.errors.map((e) => [e.line, e.reason]));
ok(mixedReasons[2] === 'empty' && mixedReasons[3] === 'bad line' && mixedReasons[4] === 'too long' && String(mixedReasons[6] ?? '').startsWith('duplicate on '),
  `existing reasons stay (got ${JSON.stringify(mixedReasons)})`);
ok(eq(mixed.rows, [{ asset: '10.1.2.5', name: 'fw-01', notSeen: false }]), 'a comma-free row is still accepted');

const longComma = N.parseNamesCsv(`h,${'a'.repeat(80)},x`, {}, []);
ok(longComma.errors.length === 1 && longComma.errors[0].reason === 'comma' && longComma.rows.length === 0, 'a comma is reported before length');

const kql = readFileSync(join(root, 'src/lib/kql.ts'), 'utf8');
ok(/export const LABEL_KQL = 'iff\(isempty\(display_name\), asset, display_name\)'/.test(kql), 'LABEL_KQL is unchanged');

const drawer = readFileSync(join(root, 'src/components/AssetInfoDrawer.tsx'), 'utf8');
const validateName = drawer.slice(drawer.indexOf('const validateName'), drawer.indexOf('const trimmedName'));
ok(/includes\(','\)/.test(validateName) && /Display names cannot contain a comma/.test(validateName), 'the asset drawer refuses a comma');
ok(/MAX_DISPLAY_NAME/.test(validateName) && /Display names are limited to 80 characters/.test(validateName), 'the asset drawer still refuses over 80 characters');
const applySave = drawer.slice(drawer.indexOf('async function applySave'), drawer.indexOf('function trySave'));
ok(/validateName\(info\.name\)/.test(applySave) && /if \(nErr\) \{ setNameErr\(nErr\); return; \}/.test(applySave), 'the drawer returns before writing a refused name');
const trySave = drawer.slice(drawer.indexOf('function trySave'), drawer.indexOf('return ('));
ok(/if \(nErr\) \{ setNameErr\(nErr\); return; \}/.test(trySave), 'Save on the drawer does not continue when the name is refused');

const id = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const validate = id.slice(id.indexOf('const validate ='), id.indexOf('const queueWrite'));
ok(/refusedDisplayName\(t\)/.test(validate) && /if \(refusal\) return refusal/.test(validate), 'Add/Edit uses refusedDisplayName before nameConflict');
const applyWrite = id.slice(id.indexOf('const applyWrite = async'), id.indexOf('const remove ='));
ok(/validate\(w\.asset, w\.info\.name\)/.test(applyWrite) && /if \(err\) \{ setEditErr\(err\); return; \}/.test(applyWrite), 'the card returns before writing a refused name');

let puts = 0;
globalThis.window = { CRIBL_API_URL: 'http://x/api/v1', CRIBL_BASE_PATH: '/app-ui/x' };
globalThis.fetch = async (url, init = {}) => {
  const method = (init.method ?? 'GET').toUpperCase();
  const path = String(url);
  if (method === 'PUT') puts++;
  if (path.includes('/system/lookups?filename=') && method === 'GET') return new Response(JSON.stringify({ filename: 'x' }), { status: 200 });
  if (path.includes('/kvstore/') && method === 'GET') return new Response('not found', { status: 404 });
  return new Response('', { status: 200 });
};

const prior = { host: { name: 'old', team: 'net' } };
puts = 0;
let commaMsg = '';
try { await I.saveAssetInfo(prior, 'host', { name: '  Paris, DC2  ', team: 'sec' }); }
catch (e) { commaMsg = e instanceof Error ? e.message : String(e); }
ok(commaMsg === 'Display names cannot contain a comma.', `saveAssetInfo refuses a comma (got ${JSON.stringify(commaMsg)})`);
ok(puts === 0, 'a comma name is not written to KV or the lookups');
ok(prior.host.name === 'old' && prior.host.team === 'net', 'a refused save leaves the previous inventory untouched');

puts = 0;
let longMsg = '';
try { await I.saveAssetInfo({}, 'host', { name: ` ${'n'.repeat(81)} `, team: 't' }); }
catch (e) { longMsg = e instanceof Error ? e.message : String(e); }
ok(longMsg === 'Display names are limited to 80 characters.', `saveAssetInfo refuses over 80 characters (got ${JSON.stringify(longMsg)})`);
ok(puts === 0, 'an over-long name is not written');

const kept = await I.saveAssetInfo({}, 'host', { name: ` ${'n'.repeat(80)} `, team: 't' });
ok(kept.inv.host.name === 'n'.repeat(80) && kept.inv.host.team === 't', 'an 80-character name is trimmed and stored');
const cleared = await I.saveAssetInfo({ host: { name: 'old', team: 't' } }, 'host', { team: 't', name: '   ' });
ok(cleared.inv.host.name === undefined && cleared.inv.host.team === 't', 'a blank name still clears');
ok(I.refusedDisplayName('Paris, DC2') === 'Display names cannot contain a comma.' && I.refusedDisplayName('n'.repeat(81)) === 'Display names are limited to 80 characters.' && I.refusedDisplayName('  ok  ') === null && I.refusedDisplayName('   ') === null, 'refusedDisplayName matches the save rule');

const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath || fail) {
  rmSync(tmp, { recursive: true, force: true });
  console.log(fail ? `test-display-name-comma: ${fail} failure(s)` : 'test-display-name-comma: all passed');
  process.exit(fail ? 1 : 0);
}

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-display-name-comma-'));
const entry = join(dir, 'entry.tsx');
writeFileSync(entry, `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SenderNamesCard } from ${JSON.stringify(join(root, 'src/pages/Identity.tsx'))};

function App() {
  const [inv, setInv] = useState({ '10.1.2.4': { name: 'fw-paris-01' } });
  return h(SenderNamesCard, {
    busy: false,
    demo: true,
    fleet: [],
    entities: [],
    rawInventory: inv,
    setInventory: (next) => { globalThis.__writes = next; setInv(next); },
    clusters: {},
    rules: [],
  });
}

createRoot(document.getElementById('root')).render(h(App));
`);
writeFileSync(join(dir, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>
<script>window.CRIBL_API_URL = 'http://pulse.test/api/v1'; window.CRIBL_BASE_PATH = '/';
window.fetch = () => Promise.resolve(new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } }));</script>
<script src="app.js"></script></body></html>`);

await build({
  entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', outfile: join(dir, 'app.js'), logLevel: 'error', jsx: 'automatic',
  loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.woff': 'empty', '.woff2': 'empty', '.ttf': 'empty' },
  define: {
    'process.env.NODE_ENV': '"production"',
    'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  },
});

const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  await page.goto(`file://${join(dir, 'index.html')}`);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const display = page.getByRole('textbox', { name: 'Display name' });
  await display.waitFor({ timeout: 5000 });
  await display.fill('Paris, DC2');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Display names cannot contain a comma.', { exact: true }).waitFor({ timeout: 5000 });
  const afterComma = await page.evaluate(() => globalThis.__writes);
  ok(afterComma === undefined, 'Edit does not write a display name that contains a comma');
  ok((await page.locator('body').innerText()).includes('fw-paris-01'), 'the previous display name stays');

  await display.fill('n'.repeat(81));
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Display names are limited to 80 characters.', { exact: true }).waitFor({ timeout: 5000 });
  ok(await page.evaluate(() => globalThis.__writes) === undefined, 'Edit does not write a name longer than 80 characters');

  await display.fill('fw-paris-edge');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.waitForFunction(() => globalThis.__writes && globalThis.__writes['10.1.2.4'] && globalThis.__writes['10.1.2.4'].name === 'fw-paris-edge', null, { timeout: 5000 });
  ok(true, 'Edit saves a comma-free name');

  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await page.getByRole('textbox', { name: 'Received name' }).fill('10.9.9.9');
  const added = page.getByRole('textbox', { name: 'Display name' });
  await added.fill('Paris, DC2');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Display names cannot contain a comma.', { exact: true }).waitFor({ timeout: 5000 });
  const afterAdd = await page.evaluate(() => globalThis.__writes);
  ok(afterAdd['10.9.9.9'] === undefined, 'Add does not write a display name that contains a comma');

  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Paste CSV', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'Paste CSV' });
  await box.fill('10.1.2.8,Paris, DC2\n10.1.2.9,lab-ok');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByText('Line 1: comma', { exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Save valid rows', exact: true }).click();
  await page.waitForFunction(() => globalThis.__writes && globalThis.__writes['10.1.2.9'] && globalThis.__writes['10.1.2.9'].name === 'lab-ok', null, { timeout: 5000 });
  const pasted = await page.evaluate(() => globalThis.__writes);
  ok(pasted['10.1.2.8'] === undefined && pasted['10.1.2.9'].name === 'lab-ok', 'Paste saves the valid row and drops the comma name');
  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
  try {
    const page = browser.contexts()[0]?.pages()[0];
    if (page) console.log((await page.locator('body').innerText()).slice(0, 2000));
  } catch { /* already closed */ }
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(tmp, { recursive: true, force: true });
}

if (fail) process.exit(1);
console.log('display-name-comma: ok');
