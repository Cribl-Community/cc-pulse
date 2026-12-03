// R4: the Assets "Gone quiet" table uses senderLabel for the Sender column, not the raw asset field.
// The received name sits beside the display name in Text body-xs-normal color subtle, and the link stays
// on the received name (D4). A sender with no display name is the received name alone.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const src = strip(readFileSync(join(root, 'src/pages/Assets.tsx'), 'utf8'));
const quiet = src.slice(src.indexOf('title="Gone quiet'), src.indexOf('<AssetInfoDrawer'));
ok(quiet.includes('aria-label="Senders gone quiet"'), 'found the Gone quiet table');
ok(/senderLabel\(String\(r\.asset\),\s*inventory\)/.test(quiet), 'Gone quiet Sender column goes through senderLabel on the received name');
ok(!/\{ id: 'asset', label: 'Sender' \s*\}/.test(quiet), 'Gone quiet Sender column is not the raw asset field');
ok(/color="subtle"/.test(quiet) && /variant="body-xs-normal"/.test(quiet), 'Gone quiet shows the received name in Text body-xs-normal color subtle');
ok(/to=\{\`\/senders\/\$\{enc\(String\(r\.asset\)\)\}\`\}/.test(quiet), 'Gone quiet links stay on the received name');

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
    // The table is behind "Look back 7 days". Seed that state so the first paint is the table.
    b.onLoad({ filter: /\/src\/pages\/Assets\.tsx$/ }, () => {
      const text = readFileSync(join(root, 'src/pages/Assets.tsx'), 'utf8');
      const next = text.replace(
        'const [retired, setRetired] = useState<Row[]>();',
        'const [retired, setRetired] = useState(globalThis.__retired);',
      );
      if (next === text) throw new Error('retired useState not found');
      return { contents: next, loader: 'tsx' };
    });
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
globalThis.__retired = [
  { worker_group: 'prod-eu', input: 'syslog:in_syslog:tcp', asset: '10.1.2.3', last_seen: Date.now() / 1000 - 3 * 86400, key_src: 'host' },
  { worker_group: 'prod-eu', input: 'syslog:in_syslog:tcp', asset: 'plain-host', last_seen: Date.now() / 1000 - 2 * 86400, key_src: 'host' },
];
globalThis.__pulse = {
  fleet: [], inventory, rawInventory: inventory, loading: false, updatedAt: new Date(), ledger: undefined,
  settings: { learning: { LOOKBACK: '-24h' } }, demo: true, error: undefined, refresh: async () => {},
  setInventory: () => {}, clusters: {}, rules: [], entities: [], win: { from: 1, to: 2 },
};
globalThis.fetch = async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });

const unescape = (s) => s.replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const html = unescape(P.renderToStaticMarkup(P.h(P.MemoryRouter, { initialEntries: ['/assets'] }, P.h(P.Assets))));
const table = html.slice(html.indexOf('aria-label="Senders gone quiet"'));
ok(table.length > 40, 'Gone quiet table rendered');

const named = table.match(/<a\b[^>]*href="([^"]*10\.1\.2\.3[^"]*)"[^>]*>fw-paris-01<\/a>(?:\s*)<span\b[^>]*>(10\.1\.2\.3)<\/span>/);
ok(!!named, 'Gone quiet: fw-paris-01 is the link text and 10.1.2.3 sits beside it');
ok(!!named && /body-xs-normal/.test(named[0]) && /foreground-subtle/.test(named[0]), 'Gone quiet: the received name is Text body-xs-normal color subtle');
ok(!!named && named[1].includes('/senders/10.1.2.3') && !named[1].includes('fw-paris'), 'Gone quiet: the link stays on the received name');
ok(!/<a\b[^>]*href="[^"]*10\.1\.2\.3[^"]*"[^>]*>10\.1\.2\.3<\/a>/.test(table), 'Gone quiet: a named sender is not printed as the raw key');
ok(/<a\b[^>]*href="[^"]*plain-host[^"]*"[^>]*>plain-host<\/a>/.test(table), 'Gone quiet: a sender with no display name is the received name');
ok(!/<a\b[^>]*href="[^"]*plain-host[^"]*"[^>]*>plain-host<\/a>\s*<span\b[^>]*>plain-host<\/span>/.test(table), 'Gone quiet: no display name means no second caption');

if (fail) process.exit(1);
console.log('assets-gone-quiet: ok');
