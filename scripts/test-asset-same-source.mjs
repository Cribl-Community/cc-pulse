// R2: the asset page Same source table and the multi-source section title use senderLabel,
// not the raw received name (D4). Links stay on the received name.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const src = strip(readFileSync(join(root, 'src/pages/Asset.tsx'), 'utf8'));
const same = src.slice(src.indexOf('title="Same source"'), src.indexOf('Alerting for this sender'));
ok(same.length > 0, 'found the Same source section');
ok(/senderLabel\(s\.asset,\s*inventory\)/.test(same), 'Same source neighbors go through senderLabel');
ok(!/>\{v\}</.test(same) && !/>\{s\.asset\}</.test(same), 'Same source does not print the raw asset field');
ok(/color="subtle"/.test(same) && /variant="body-xs-normal"/.test(same), 'Same source shows the received name in Text body-xs-normal color subtle');
ok(/to=\{assetPath\(s\)\}/.test(same), 'Same source links stay on assetPath (the received name)');

const multi = src.slice(src.indexOf('{mine.length > 1'), src.indexOf('<AssetInfoDrawer'));
ok(multi.length > 0, 'found the multi-source section');
ok(!/\$\{asset\} sends to/.test(multi), 'multi-source title is not the raw received name');
ok(/named\.label/.test(multi) && /sends to \$\{mine\.length\} sources/.test(multi), 'multi-source title uses the display label');
ok(/named\.received/.test(multi) && /color="subtle"/.test(multi), 'multi-source title shows the received name in subtle text when it differs');

const entry = join(root, 'node_modules/.tmp-asset-same-source-entry.mjs');
const out = join(root, 'node_modules/.tmp-asset-same-source-bundle.mjs');
writeFileSync(entry, [
  "export { Asset } from '../src/pages/Asset.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { createElement as h } from 'react';",
  "export { MemoryRouter, Routes, Route } from 'react-router-dom';",
].join('\n'));
const fakes = {
  name: 'fake-state',
  setup(b) {
    b.onResolve({ filter: /\/state$/ }, (a) => (a.importer.includes('/src/') ? { path: 'fake-state', namespace: 'fake' } : undefined));
    b.onLoad({ filter: /^fake-state$/, namespace: 'fake' }, () => ({ loader: 'js', contents: [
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

const ent = (asset, input, state = 'ok') => ({
  key: `g|${input}|${asset}`, group: 'g', input, asset, state, raw: state, signal: '', silent_s: 60, tolerance_s: 900,
  gap_s: 60, active_min: 20, events: 10, events_1h: 4, vol_ratio: 1, max_lag_s: 0, lag_now_s: 0, min_lag_s: 0,
  key_src: 'ip', maintenance: '', cluster: '', last_seen: 1_700_000_000, last_seen_utc: '', overridden: false,
});
const syslog = 'syslog:in_syslog:tcp';
const inventory = { '10.1.2.3': { name: 'fw-paris-01' }, '007200001234': { name: 'PA-3260-PAR-A' } };
globalThis.__pulse = {
  fleet: [
    ent('10.1.2.3', syslog),
    ent('10.1.2.3', 'tcp:in_tcp'),
    ent('007200001234', syslog),
    ent('plain-host', syslog),
  ],
  inventory, rawInventory: inventory, entities: [], activity: {},
  demo: false, clusters: {}, rules: [], setInventory: () => {},
  loading: false, updatedAt: new Date(1), ledger: undefined, win: { from: 1, to: 2 }, truncated: undefined,
  settings: { learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h' }, rollup: 'off', refresh: 'manual' },
  applyOverride: () => {},
};
const unescape = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const html = unescape(P.renderToStaticMarkup(P.h(P.MemoryRouter, { initialEntries: ['/senders/10.1.2.3'] },
  P.h(P.Routes, null, P.h(P.Route, { path: '/senders/:sender', element: P.h(P.Asset) })))));

const named = html.match(/<a\b[^>]*href="([^"]*007200001234[^"]*)"[^>]*>PA-3260-PAR-A<\/a>(?:\s*)<span\b[^>]*>(007200001234)<\/span>/);
ok(!!named, 'Same source: PA-3260-PAR-A is the link text and 007200001234 sits beside it');
ok(!!named && /body-xs-normal/.test(named[0]) && /foreground-subtle/.test(named[0]), 'Same source: the received name is Text body-xs-normal color subtle');
ok(!!named && named[1].includes('/senders/007200001234') && !named[1].includes('PA-3260'), 'Same source: the link stays on the received name');
ok(!/<a\b[^>]*href="[^"]*007200001234[^"]*"[^>]*>007200001234<\/a>/.test(html), 'Same source: a named neighbor is not printed as the raw key');
ok(/<a\b[^>]*href="[^"]*plain-host[^"]*"[^>]*>plain-host<\/a>/.test(html), 'Same source: a neighbor with no display name is the received name');
ok(!/<a\b[^>]*href="[^"]*plain-host[^"]*"[^>]*>plain-host<\/a>\s*<span\b[^>]*>plain-host<\/span>/.test(html), 'Same source: no display name means no second caption');

const at = html.indexOf('sends to 2 sources');
const title = at < 0 ? '' : html.slice(Math.max(0, at - 800), at);
ok(at >= 0 && title.includes('fw-paris-01'), 'multi-source title leads with the display name');
ok(/10\.1\.2\.3/.test(title) && /body-xs-normal/.test(title) && /foreground-subtle/.test(title), 'multi-source title keeps the received name in subtle text');
ok(!/10\.1\.2\.3 sends to 2 sources/.test(html), 'multi-source title does not open with the received name');

if (fail) process.exit(1);
console.log('asset-same-source: ok');
