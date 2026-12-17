#!/usr/bin/env node
// Spec 082 F10: the "New N" Tag next to the Overview title and the new-source count on the Sender names nav item.
// Both read the shell's one novelty pass (src/noveltyContext.tsx). Bundles App.tsx and ui.tsx with esbuild and
// renders with react-dom/server, handing the shell fixed items through NoveltyCtx.
// Run: node scripts/test-new-count.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const API = 'http://pulse.test/api/v1';
const entry = join(root, 'node_modules/.tmp-new-count-entry.mjs');
const out = join(root, 'node_modules/.tmp-new-count-bundle.mjs');
writeFileSync(entry, [
  "export * as app from '../src/App.tsx';",
  "export * as ui from '../src/components/ui.tsx';",
  "export * as nc from '../src/noveltyContext.tsx';",
  "export { TimeScopeProvider } from '../src/state.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { createElement as h } from 'react';",
  "export { Tag } from '@capra/core';",
  "export { MemoryRouter } from 'react-router-dom';",
].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--jsx=automatic',
  '--loader:.css=empty', '--loader:.svg=empty', '--loader:.png=empty', '--log-level=error', `--define:window.CRIBL_API_URL="${API}"`,
  '--define:window.CRIBL_BASE_PATH="/"', '--define:process.env.NODE_ENV="production"',
  '--define:import.meta.env={"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  `--outfile=${out}`, '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'], { stdio: 'inherit' });
let fetches = 0;
globalThis.fetch = async () => { fetches++; return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } }); };
let mod;
try { mod = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }
const { app, ui, nc, TimeScopeProvider, renderToStaticMarkup, h, Tag, MemoryRouter } = mod;

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const src = (p) => readFileSync(join(root, p), 'utf8');

const SRC = (input) => ({ kind: 'source', group: 'g1', input, lastSeenS: 1, watched: true, senders: 2 });
const items = [SRC('syslog:in_a'), SRC('syslog:in_b'), { kind: 'sender', group: 'g1', input: 'syslog:in_c', asset: 'fw-1', lastSeenS: 1, keySrc: 'host' },
  { kind: 'burst', group: 'g1', input: 'syslog:in_c', count: 300, examples: ['a'] }, { kind: 'over-cap', group: 'g1', input: 'syslog:in_d' }];
const value = (list) => ({ items: list, acknowledge: async () => {}, undo: async () => {}, canUndo: false });

/* ── newCount ── */
const c = nc.newCount(items);
ok(c.all === 5 && c.sources === 2, `newCount: all = every item (5), sources = kind 'source' only (2) (got ${JSON.stringify(c)})`);
ok(JSON.stringify(nc.newCount([])) === '{"all":0,"sources":0}', 'newCount([]) is 0 / 0');

/* ── nav badge on Sender names, on any route ── */
const navOf = (url, list) => {
  const html = renderToStaticMarkup(h(MemoryRouter, { initialEntries: [url] }, h(nc.NoveltyCtx.Provider, { value: value(list) }, h(app.Shell))));
  return html.slice(0, html.indexOf('<main'));
};
for (const url of ['/', '/sender-names', '/settings/general']) {
  const nav = navOf(url, items);
  const link = (nav.match(/<a\b[^>]*href="\/sender-names"[^>]*>[\s\S]*?<\/a>/) ?? [''])[0];
  ok(/2 new sources/.test(link) && />2</.test(link), `${url}: the Sender names nav item shows 2 (the new sources, not all 5 items)`);
  ok(!/new source/.test(nav.replace(link, '')), `${url}: no other nav item carries the count`);
}
ok(!/new source/.test(navOf('/', [items[2]])), 'nav: only a new sender (no new source) → no badge');
ok(!/new source/.test(navOf('/', [])), 'nav: 0 new items → no badge');
ok(!/new source/.test(renderToStaticMarkup(h(MemoryRouter, { initialEntries: ['/'] }, h(app.Shell)))), 'nav without a provider → no badge');

/* ── the Page titleTag slot ── */
const page = (props) => renderToStaticMarkup(h(MemoryRouter, null, h(TimeScopeProvider, null, h(ui.Page, { crumbs: [{ label: 'Overview' }], ...props }))));
const tagged = page({ titleTag: h(Tag, { color: 'info' }, 'New 5') });
const h1 = tagged.indexOf('<h1'), tagAt = tagged.indexOf('New 5');
ok(h1 >= 0 && tagAt > h1 && tagged.slice(h1, tagAt).includes('</h1>') && tagged.includes('page-title-row'), 'Page draws titleTag right after the h1 title');
ok(!page({}).includes('page-title-row'), 'Page without titleTag draws the plain title');

/* ── Overview wiring (static) ── */
const ov = src('src/pages/Overview.tsx'), shell = src('src/App.tsx'), ctx = src('src/noveltyContext.tsx');
ok(/newCount\(novelty\.items\)\.all/.test(ov) && /newN > 0 \?\s*<Tag\b[^>]*>\{`New \$\{newN\}`\}<\/Tag>\s*:\s*undefined/.test(ov) && /titleTag=\{newTag\}/.test(ov),
  'Overview: titleTag is a Tag "New N" with N = all new items, and nothing when N is 0');
ok(/useNoveltyCtx\(\)/.test(ov) && !/useNovelty\(/.test(ov), 'Overview reads the shared context and runs no detection of its own');
ok(/<NoveltyProvider>[\s\S]*<Shell \/>[\s\S]*<\/NoveltyProvider>/.test(shell) && /useNoveltyCtx\(\)/.test(shell), 'App: NoveltyProvider wraps the Shell, which reads the same context');
const callers = ['src/pages/Overview.tsx', 'src/App.tsx', 'src/noveltyContext.tsx', 'src/components/NewSince.tsx']
  .filter((p) => /\buseNovelty\(/.test(src(p)));
ok(callers.length === 1 && callers[0] === 'src/noveltyContext.tsx' && (ctx.match(/\buseNovelty\(/g) ?? []).length === 1, `one novelty pass: useNovelty is called once, in NoveltyProvider (got ${callers.join(', ')})`);
ok(/demo \? \[\]/.test(ctx), 'NoveltyProvider keeps the demo → no groups rule');
ok(fetches === 0, `rendering the nav and title adds no KV reads or searches (fetches: ${fetches})`);

console.log(fail ? `\nnew-count tests: ${fail} failure(s)` : '\nnew-count tests OK');
process.exit(fail ? 1 : 0);
