#!/usr/bin/env node
// Spec 069 F9: the in-app Docs page (src/pages/Docs.tsx) in a real browser.
// Checks that the page navigation (a vertical Capra TabNav of links, no checkboxes) navigates and marks the current
// page, that every label fits on one line (32 characters at most), that an
// unknown slug lands on /docs (replace), that in-app links in the reading column go through the router and external
// ones open a new tab, and that code blocks get a line-number gutter and a working copy button.
// Run: node scripts/test-docs-page.mjs
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { findPlaywright, PLAYWRIGHT_HELP } from './lib/find-playwright.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };

/* ── static checks on the source ── */
const src = readFileSync(join(root, 'src/pages/Docs.tsx'), 'utf8');
const app = readFileSync(join(root, 'src/App.tsx'), 'utf8');
ok(/path="\/docs\/:slug\?" element=\{<Docs \/>\}/.test(app), 'App.tsx: /docs/:slug? renders <Docs />');
ok(/label="Documentation"/.test(app) && !/github\.com/.test(app), 'App.tsx: the Documentation item has no github.com href');
ok(/<TabNav\b[^>]*tabPlacement="vertical"[^>]*aria-label="Documentation pages"/.test(src) && !/<Tree\b/.test(src),
  'Docs.tsx: the page navigation is a vertical Capra TabNav labelled "Documentation pages" (no Tree)');
const titles = [...readFileSync(join(root, 'src/lib/docsTree.ts'), 'utf8').matchAll(/title: '([^']+)'/g)].map((m) => m[1]);
const long = titles.filter((t) => t.length > 32);
ok(titles.length > 0 && long.length === 0, `navigation labels are 32 characters or fewer (Capra TabNav)${long.length ? ` (${long.join(', ')})` : ''}`);
ok(/<Prose\b/.test(src) && /<TableOfContents\b[^>]*contentRef=\{contentRef\}/.test(src), 'Docs.tsx: Prose reading column, TableOfContents with contentRef');
ok(/<Navigate to="\/docs" replace \/>/.test(src), 'Docs.tsx: an unknown slug redirects to /docs with replace');
ok(!/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(src), 'Docs.tsx: no hard-coded color literals');
const css = readFileSync(join(root, 'src/App.css'), 'utf8');
const docsCss = css.slice(css.indexOf('/* Spec 069: in-app documentation'));
ok(docsCss.length > 0 && !/#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i.test(docsCss), 'docs CSS: colors come from token() only');

const pwPath = findPlaywright();
if (!pwPath) { console.log(`✘ ${PLAYWRIGHT_HELP}`); process.exit(1); }

/* ── browser: bundle the Docs page with the docs/ sources inlined (esbuild has no import.meta.glob) ── */
const dir = mkdtempSync(join(root, 'node_modules', '.tmp-docs-page-'));
const sources = Object.fromEntries(readdirSync(join(root, 'docs')).filter((f) => f.endsWith('.md')).map((f) => [f, readFileSync(join(root, 'docs', f), 'utf8')]));
const images = Object.fromEntries(readdirSync(join(root, 'docs/images')).map((f) => [f, pathToFileURL(join(root, 'docs/images', f)).href]));
const contentPlugin = {
  name: 'docs-content',
  setup(b) {
    b.onLoad({ filter: /docsContent\.ts$/ }, () => ({
      loader: 'js',
      contents: `export const DOC_SOURCES = ${JSON.stringify(sources)}; export const DOC_IMAGES = ${JSON.stringify(images)};`,
    }));
  },
};
const entry = join(dir, 'entry.tsx');
writeFileSync(entry, `
import { createElement as h } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useHref, useLocation, useNavigate } from 'react-router-dom';
import { RouterProvider } from '@capra/core';
import { Docs } from ${JSON.stringify(join(root, 'src/pages/Docs.tsx'))};

function Probe() {
  const loc = useLocation();
  globalThis.__nav = useNavigate();
  globalThis.__loc = loc.pathname + loc.hash;
  globalThis.__key = loc.key;
  return null;
}
// App.tsx wraps the routes in Capra's RouterProvider, so TabNav links route client-side; the test does the same.
function Shell({ children }) {
  const navigate = useNavigate();
  return h(RouterProvider, { navigate: (to) => navigate(to), useHref }, children);
}
createRoot(document.getElementById('root')).render(
  h(MemoryRouter, { initialEntries: ['/docs'] },
    h(Probe),
    h(Shell, null, h(Routes, null, h(Route, { path: '/docs/:slug?', element: h(Docs) }), h(Route, { path: '*', element: h('p', { id: 'elsewhere' }, 'elsewhere') })))));
`);
writeFileSync(join(dir, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>
<script>window.CRIBL_API_URL = 'http://pulse.test/api/v1'; window.CRIBL_BASE_PATH = '/';
window.__opened = []; window.open = (u, t) => { window.__opened.push([u, t]); return null; };
window.__copied = []; Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.__copied.push(t); return Promise.resolve(); } } });</script>
<script src="app.js"></script></body></html>`);

await build({
  entryPoints: [entry], bundle: true, format: 'iife', platform: 'browser', outfile: join(dir, 'app.js'), logLevel: 'error', jsx: 'automatic',
  plugins: [contentPlugin],
  loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty', '.woff': 'empty', '.woff2': 'empty', '.ttf': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}' },
});

const h1Of = (file) => (/^#\s+(.+)$/m.exec(sources[file]) ?? [])[1]?.replace(/[`*_]/g, '').trim();
const require = createRequire(import.meta.url);
const { chromium } = require(pwPath);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('PAGEERROR', e.message); });
  await page.goto(`file://${join(dir, 'index.html')}`);
  const loc = () => page.evaluate(() => globalThis.__loc);
  const h1 = () => page.locator('article h1').first().innerText();
  const nav = page.getByRole('navigation', { name: 'Documentation pages' });
  await nav.waitFor({ timeout: 5000 });
  if (process.env.DOCS_SHOT) await page.screenshot({ path: `${process.env.DOCS_SHOT}-index.png` });
  ok((await h1()) === h1Of('README.md'), `/docs shows the index page (${await h1()})`);
  ok(await page.locator('h1').count() === 1, 'one h1: the page title is the first heading (no PageHeader)');
  ok(await nav.getByRole('checkbox').count() === 0 && await nav.locator('input[type="checkbox"]').count() === 0, 'the page navigation has no checkboxes');
  const link = (name) => nav.getByRole('link', { name, exact: true });
  const current = async () => (await nav.locator('[aria-current="page"]').allInnerTexts()).map((t) => t.trim());
  ok((await current()).join() === 'Pulse documentation', `the current page is marked aria-current (${(await current()).join()})`);
  for (const g of ['Getting started', 'How Pulse works', 'Reference']) ok(await nav.getByText(g, { exact: true }).first().isVisible(), `the group "${g}" is listed`);
  const heights = await nav.getByRole('link').evaluateAll((els) => els.map((e) => [e.textContent.trim(), e.getBoundingClientRect().height]));
  const minH = Math.min(...heights.map(([, hh]) => hh));
  const tall = heights.filter(([, hh]) => hh > minH * 1.5).map(([t]) => t);
  ok(heights.length > 0 && tall.length === 0, `no navigation label wraps${tall.length ? ` (${tall.join(', ')})` : ''}`);

  // A page link in the current group navigates, and the mark follows.
  await link('Install Pulse').click();
  await page.waitForFunction(() => globalThis.__loc === '/docs/install', null, { timeout: 5000 }).catch(() => {});
  ok((await loc()) === '/docs/install', `clicking a navigation link navigates (URL ${await loc()})`);
  ok((await h1()) === h1Of('install.md'), `…and the content changes (${await h1()})`);
  ok((await current()).join() === 'Install Pulse', `the aria-current mark follows the page (${(await current()).join()})`);

  // A page in another group is reachable and navigates.
  const other = nav.getByRole('link', { name: 'The Stream pack', exact: true });
  if (!(await other.isVisible().catch(() => false))) await nav.getByText('How Pulse works', { exact: true }).first().click();
  await other.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  ok(await other.isVisible(), 'a page in another group is reachable');
  await other.click();
  await page.waitForFunction(() => globalThis.__loc === '/docs/stream-pack', null, { timeout: 5000 }).catch(() => {});
  ok((await loc()) === '/docs/stream-pack' && (await h1()) === h1Of('stream-pack.md'), `clicking a page in another group navigates (${await loc()})`);
  if (process.env.DOCS_SHOT) await page.screenshot({ path: `${process.env.DOCS_SHOT}-stream-pack.png` });

  // Links in the reading column.
  await page.evaluate(() => globalThis.__nav('/docs/install'));
  await page.waitForFunction(() => globalThis.__loc === '/docs/install', null, { timeout: 5000 });
  await page.locator('article a[href="/docs/ask-pulse"]').first().click();
  await page.waitForFunction(() => globalThis.__loc === '/docs/ask-pulse', null, { timeout: 5000 }).catch(() => {});
  ok((await loc()) === '/docs/ask-pulse' && (await h1()) === h1Of('ask-pulse.md'), `an in-app link in the page goes through navigate() (${await loc()})`);
  await page.evaluate(() => globalThis.__nav('/docs/install'));
  await page.waitForFunction(() => globalThis.__loc === '/docs/install', null, { timeout: 5000 });
  await page.locator('article a[href^="https://"]').first().click();
  const opened = await page.evaluate(() => globalThis.__opened);
  ok(opened.length === 1 && /^https:\/\//.test(opened[0][0]) && opened[0][1] === '_blank', 'an external link opens in a new tab');
  ok((await loc()) === '/docs/install', 'an external link does not change the app route');

  // Unknown slug → /docs, replacing the history entry.
  await page.evaluate(() => globalThis.__nav('/docs/no-such-page'));
  await page.waitForFunction(() => globalThis.__loc === '/docs', null, { timeout: 5000 }).catch(() => {});
  ok((await loc()) === '/docs', `an unknown slug redirects to /docs (${await loc()})`);
  await page.evaluate(() => globalThis.__nav(-1));
  await page.waitForFunction(() => globalThis.__loc !== '/docs', null, { timeout: 5000 }).catch(() => {});
  ok((await loc()) === '/docs/install', `the redirect replaced the history entry (back goes to ${await loc()})`);

  // Code blocks: gutter and copy button.
  const codeFile = Object.keys(sources).find((f) => /^```/m.test(sources[f]));
  await page.evaluate((p) => globalThis.__nav(p), `/docs/${codeFile.replace(/\.md$/, '')}`);
  await page.locator('.pulse-code').first().waitFor({ timeout: 5000 });
  const blocks = await page.locator('.pulse-code').count();
  ok(blocks > 0 && await page.locator('.pulse-code .pulse-code-gutter').count() === blocks, `every code block has a line-number gutter (${codeFile}: ${blocks})`);
  const lines = await page.locator('.pulse-code').first().evaluate((b) => [b.querySelector('.pulse-code-gutter').textContent.split('\n').length, b.querySelector('code').textContent.split('\n').length]);
  ok(lines[0] === lines[1], `the gutter numbers every line (${lines[0]} / ${lines[1]})`);
  const copy = page.getByRole('button', { name: 'Copy code' });
  ok(await copy.count() === blocks, 'every code block has a copy button');
  await copy.first().click();
  const copied = await page.evaluate(() => globalThis.__copied);
  const firstCode = await page.locator('.pulse-code code').first().textContent();
  ok(copied.length === 1 && copied[0] === firstCode, 'the copy button copies the code block text');
  ok((await loc()) === `/docs/${codeFile.replace(/\.md$/, '')}`, 'the copy button does not navigate');
  ok(await page.getByRole('navigation', { name: 'On this page' }).count() === 1, 'the "On this page" rail is there');
  ok(errors.length === 0, `no page errors (${errors.join('; ')})`);
} catch (e) {
  fail++;
  console.log('✘ browser pass threw', e?.message || e);
} finally {
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

console.log(fail ? `\ndocs page tests: ${fail} failure(s)` : '\ndocs page tests OK');
process.exit(fail ? 1 : 0);
