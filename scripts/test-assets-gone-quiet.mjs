// Spec 087 D17: the Senders page no longer has the "Gone quiet for longer than the detection window" Section
// nor its 7-day retiredQuery search: those senders appear in the main not-seen table as "not seen since …".
// (Before 087 this suite checked R4, the Gone quiet Sender column; R4 now lives on the not-seen table.)
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const src = strip(readFileSync(join(root, 'src/pages/Assets.tsx'), 'utf8'));
ok(!/Gone quiet for longer than the detection window/.test(src), 'Assets.tsx has no Gone quiet Section');
ok(!/Senders gone quiet/.test(src), 'Assets.tsx has no Senders gone quiet table');
ok(!/retiredQuery/.test(src), 'Assets.tsx does not use retiredQuery');
ok(!/'-7d'/.test(src) && !/"-7d"/.test(src), 'Assets.tsx runs no -7d search');
ok(!/Look back 7 days/.test(src), 'Assets.tsx has no Look back 7 days button');
const notSeen = src.slice(src.indexOf('aria-label="Senders not seen"'));
ok(/senderLabel\(r\.asset,\s*inventory\)/.test(notSeen), 'the not-seen table Sender column goes through senderLabel (R4 moved here)');
const kql = readFileSync(join(root, 'src/lib/kql.ts'), 'utf8');
ok(!/retiredQuery/.test(kql), 'kql.ts no longer defines retiredQuery');

const entry = join(root, 'node_modules/.tmp-assets-gone-quiet-entry.mjs');
const out = join(root, 'node_modules/.tmp-assets-gone-quiet-bundle.mjs');
writeFileSync(entry, [
  "export { Assets } from '../src/pages/Assets.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { createElement as h } from 'react';",
  "export { MemoryRouter } from 'react-router-dom';",
].join('\n'));
const fakes = {
  name: 'fakes',
  setup(b) {
    b.onResolve({ filter: /\/state$/ }, (a) => (a.importer.includes('/src/') ? { path: 'fake-state', namespace: 'fake' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ loader: 'js', contents: [
      "export const STATE_COLOR = { missing: 'danger', late: 'warning', delayed: 'warning', covered: 'info', acked: 'info', ok: 'success', learning: 'info', maintenance: 'default', muted: 'default' };",
      'export const usePulse = () => globalThis.__pulse;',
    ].join('\n') }));
  },
};
await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', jsx: 'automatic', logLevel: 'error', outfile: out, plugins: [fakes],
  loader: { '.css': 'empty', '.svg': 'empty', '.png': 'empty' },
  define: { 'window.CRIBL_API_URL': '"http://pulse.test/api/v1"', 'window.CRIBL_BASE_PATH': '"/"', 'process.env.NODE_ENV': '"production"',
    'import.meta.env': '{"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}' },
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' } });
let P;
try { P = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }

const inventory = { '10.1.2.3': { name: 'fw-paris-01' } };
globalThis.__pulse = {
  fleet: [], inventory, rawInventory: inventory, loading: false, updatedAt: new Date(), ledger: undefined,
  settings: { learning: { LOOKBACK: '-24h' } }, demo: true, error: undefined, refresh: async () => {},
  setInventory: () => {}, clusters: {}, rules: [], entities: [], win: { from: 1, to: 2 },
};
globalThis.fetch = async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });

const unescape = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const html = unescape(P.renderToStaticMarkup(P.h(P.MemoryRouter, { initialEntries: ['/assets'] }, P.h(P.Assets))));
ok(html.includes('Senders'), 'the Senders page renders');
ok(!html.includes('Gone quiet'), 'rendered Senders page has no Gone quiet Section');
ok(!html.includes('aria-label="Senders gone quiet"'), 'rendered Senders page has no gone-quiet table');
ok(!html.includes('Look back 7 days'), 'rendered Senders page has no Look back 7 days button');

if (fail) process.exit(1);
console.log('assets-gone-quiet: ok');
