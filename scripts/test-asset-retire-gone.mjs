// R2 (D15): Retire… on the Sender page must also be offered for a sender that has left the snapshot. The Not seen lists
// (Overview, Senders) link to the Sender page, and gone-for-good senders are the main case for retiring, so the `!e`
// empty state has to carry Retire… when _seen still knows the sender (useNotSeen).
// The page is bundled with esbuild and rendered for real; `usePulse` from '../state' is swapped for a fixture.
// Run: node scripts/test-asset-retire-gone.mjs
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, msg) => { console.log(`${c ? '✔' : '✘'} ${msg}`); if (!c) fail++; };

// Source: the empty branch reads useNotSeen and opens the shared RetireModal with the _seen row (no write of its own).
const src = readFileSync(join(root, 'src/pages/Asset.tsx'), 'utf8');
ok(/useNotSeen\(nowS\)/.test(src), 'Sender page reads the not-seen senders (useNotSeen)');
const empty = src.slice(src.indexOf('if (!e) return'), src.indexOf('const why ='));
ok(/Retire…/.test(empty), 'the !e branch offers Retire…');
ok(/<RetireModal isOpen=\{retiring\} senders=\{\[\{ input: gone\.input, asset: gone\.asset, last_seen: gone\.last_seen \}\]\}/.test(empty), 'the !e branch retires the _seen row through RetireModal');
ok(/reloadNotSeen\(\)/.test(empty), 'after retiring, the not-seen list is read again so the sender drops out');
ok(!/setOverrides\(|retireOverrides\(/.test(src), 'Sender page writes no retire override itself');

const entry = join(root, 'node_modules/.tmp-asset-retire-gone-entry.mjs');
const out = join(root, 'node_modules/.tmp-asset-retire-gone-bundle.mjs');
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
globalThis.fetch = async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
let P;
try { P = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }

const nowS = Math.floor(Date.now() / 1000);
const syslog = 'syslog:in_syslog:tcp';
const ent = (asset, state = 'ok') => ({
  key: `g|${syslog}|${asset}`, group: 'g', input: syslog, asset, state, raw: state, signal: '', silent_s: 60, tolerance_s: 900,
  gap_s: 60, active_min: 20, events: 10, events_1h: 4, vol_ratio: 1, max_lag_s: 0, lag_now_s: 0, min_lag_s: 0,
  key_src: 'ip', maintenance: '', cluster: '', last_seen: nowS - 60, last_seen_utc: '', overridden: false,
});
// A roll-call snapshot's own not_seen row: notSeenRows keeps it (withKnown), as it keeps the _seen rows on a live read.
const goneRow = { worker_group: 'g', input: syslog, asset: 'old-fw', state: 'not_seen', raw_state: 'not_seen', first_seen: nowS - 10 * 86400, last_seen: nowS - 3 * 86400, silent_min: 3 * 1440 };
const base = (over) => ({
  fleet: [], entities: [], inventory: {}, rawInventory: {}, activity: {}, demo: false, clusters: {}, rules: [], setInventory: () => {},
  loading: false, updatedAt: new Date(nowS * 1000), ledger: undefined, win: { from: 1, to: 2 }, truncated: undefined,
  stateReason: undefined, stateSource: 'live',
  settings: { learning: { K: 3, MIN_GAP: 300, MAX_GAP: 14400, LEARN_MIN: 10, LOOKBACK: '-24h' }, rollup: 'off', refresh: 'manual' },
  applyOverride: () => {}, ...over,
});
const unescape = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const render = (path, over) => {
  globalThis.__pulse = base(over);
  return unescape(P.renderToStaticMarkup(P.h(P.MemoryRouter, { initialEntries: [path] },
    P.h(P.Routes, null, P.h(P.Route, { path: '/senders/:sender', element: P.h(P.Asset) })))));
};

// The finding: a sender in the Not seen list (left the snapshot) opens its own page and must find Retire….
const gonePage = render(`/senders/old-fw?input=${encodeURIComponent(syslog)}&group=g`, { entities: [goneRow] });
ok(/has not sent anything/.test(gonePage), 'gone sender: the empty state still says it has not sent anything');
ok(/Retire…/.test(gonePage), 'gone sender (Not seen list): the Sender page offers Retire…');
ok(/not seen since/.test(gonePage) && /in_syslog/.test(gonePage), 'gone sender: the empty state says where and when it was last seen');

// A name Pulse knows nothing about (not in the snapshot, not in _seen): nothing to retire.
const unknown = render('/senders/never-was', { entities: [goneRow] });
ok(/has not sent anything/.test(unknown) && !/Retire…/.test(unknown), 'unknown sender: empty state, no Retire…');

// A sender in the fleet keeps its Retire… (unchanged).
const live = render(`/senders/fw-01?input=${encodeURIComponent(syslog)}&group=g`, { fleet: [ent('fw-01', 'missing')], entities: [ent('fw-01', 'missing')] });
ok(/Retire…/.test(live) && /Why it is missing/.test(live), 'fleet sender: Retire… still on the page');

process.exit(fail ? 1 : 0);
