// T2: Paste CSV "Save valid rows" must not write the previous preview after the text box changes.
// Editing the box clears the preview (Save stays disabled until Preview of the current text).
// Save parses the text in the box, so a stale preview cannot be the rows that are written.
// Run: node scripts/test-paste-csv-stale.mjs
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

const src = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const pasteAt = src.indexOf('const onPasteText');
const applyAt = src.indexOf('const applyPaste');
const pasteFn = src.slice(pasteAt, src.indexOf('const previewPaste', pasteAt));
const applyFn = src.slice(applyAt, src.indexOf('const now = Date.now()', applyAt));
ok(/setPasteText\(text\)/.test(pasteFn) && /setPastePreview\(undefined\)/.test(pasteFn), 'editing the paste box clears the preview');
ok(!/onChange=\{setPasteText\}/.test(src), 'Paste CSV onChange is not setPasteText alone');
ok(/onChange=\{onPasteText\}/.test(src), 'Paste CSV onChange is the handler that drops the preview');
ok(/parseNamesCsv\(pasteText,\s*rawInventory,\s*seen\)/.test(applyFn), 'Save parses the text currently in the box');
ok(!/pastePreview\s*\?\?/.test(applyFn), 'Save does not fall back to the last preview');

const pwPath = findPlaywright();
ok(!!pwPath, 'Playwright is available');
if (!pwPath || fail) {
  console.log(fail ? `test-paste-csv-stale: ${fail} failure(s)` : 'test-paste-csv-stale: all passed');
  process.exit(fail ? 1 : 0);
}

const dir = mkdtempSync(join(root, 'node_modules', '.tmp-paste-csv-stale-'));
const entry = join(dir, 'entry.tsx');
writeFileSync(entry, `
import { createElement as h, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { SenderNamesCard } from ${JSON.stringify(join(root, 'src/pages/Identity.tsx'))};

function App() {
  const [inv, setInv] = useState({});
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
  await page.getByRole('button', { name: 'Paste CSV', exact: true }).click();
  const box = page.getByRole('textbox', { name: 'Paste CSV' });
  await box.waitFor({ timeout: 5000 });
  await box.fill('10.1.2.3,alpha');
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  await page.getByText('alpha', { exact: true }).waitFor({ timeout: 5000 });
  const save = page.getByRole('button', { name: 'Save valid rows', exact: true });
  ok(await save.isEnabled(), 'Preview of the current CSV enables Save valid rows');

  await box.fill('10.1.2.4,beta');
  const enabled = await save.isEnabled();
  if (enabled) {
    await save.click();
  } else {
    const shown = await page.locator('body').innerText();
    ok(!shown.includes('alpha'), 'editing the box clears the preview of the previous CSV');
    ok(!shown.includes('10.1.2.3'), 'the previous received name is not left in the preview');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByText('beta', { exact: true }).waitFor({ timeout: 5000 });
    ok(await save.isEnabled(), 'Preview of the edited CSV enables Save');
    await save.click();
  }
  await page.waitForFunction(() => globalThis.__writes && globalThis.__writes['10.1.2.4'] && globalThis.__writes['10.1.2.4'].name === 'beta', null, { timeout: 5000 });
  const wrote = await page.evaluate(() => globalThis.__writes);
  ok(wrote['10.1.2.4']?.name === 'beta', 'Save writes the display name from the text box');
  ok(wrote['10.1.2.3'] === undefined, 'Save does not write the previous preview');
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
}

if (fail) process.exit(1);
console.log('paste-csv-stale: ok');
