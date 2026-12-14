#!/usr/bin/env node
// Spec 078 F5: Sender names during a gap. Server-renders CensusTable and checks the rows, order, Changing Tag,
// Found by text and the two actions; reads the page source for the wiring. Run: node scripts/test-sender-gap.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-sender-gap-entry.mjs');
const out = join(root, 'node_modules/.tmp-sender-gap-bundle.mjs');
writeFileSync(entry, [
  "export { CensusTable, foundBy } from '../src/components/CensusRows.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { MemoryRouter } from 'react-router-dom';",
  "export { createElement as h } from 'react';",
].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--jsx=automatic',
  '--loader:.css=empty', '--loader:.svg=empty', '--loader:.png=empty', '--log-level=error', '--define:window.CRIBL_API_URL="http://pulse.test/api/v1"',
  '--define:window.CRIBL_BASE_PATH="/"', '--define:process.env.NODE_ENV="production"',
  '--define:import.meta.env={"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  `--outfile=${out}`, '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'], { stdio: 'inherit' });
let mod;
try { mod = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }
const { CensusTable, foundBy, renderToStaticMarkup, MemoryRouter, h } = mod;

let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const s = (input, senders, srcs, suspect = false) => ({ worker_group: 'default', input, senders, perMinute: senders, churn: suspect ? 10 : 1, srcs, suspect });
const sources = [
  s('syslog:small', 50, [{ asset_src: 'host', senders: 50 }]),
  s('syslog:big', 5000, [{ asset_src: 'ip', senders: 4000 }, { asset_src: 'host', senders: 1000 }], true),
  s('http:mid', 900, [{ asset_src: 'host', senders: 900 }]),
];
const html = renderToStaticMarkup(h(MemoryRouter, null, h(CensusTable, { sources, onSample() {}, onChoose() {} })));
const at =(t) => html.indexOf(t);
ok(at('big') > 0 && at('big') < at('mid') && at('mid') < at('small'), 'rows sorted by senders, descending');
for (const t of ['Source', 'Worker group', 'Senders (about)', 'Found by', 'Names']) ok(html.includes(t), `column ${t}`);
ok(html.includes('Changing') && html.split('Changing').length === 2, 'one Changing Tag, on the suspect source');
ok(foundBy(sources[1]) === 'ip +1 more' && html.includes('ip +1 more'), 'Found by shows the main rule and +N more');
ok(foundBy(sources[0]) === 'host', 'one rule has no +N more');
ok(html.split('Sample names').length === 4 && html.split('Choose key').length === 4, 'Sample names and Choose key on every row');

const comp = readFileSync(join(root, 'src/components/CensusRows.tsx'), 'utf8');
ok(/sampleNamesQuery\(dataset, source\.input\), '-1h'/.test(comp), 'Sample names runs sampleNamesQuery over -1h');
ok(/keyHint\(/.test(comp) && /<Drawer/.test(comp) && /Choose key/.test(comp), 'Drawer shows keyHint and a Choose key button');
const page = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
ok(/Counted from the last hour of heartbeats, because the daily count did not finish/.test(page), 'D5 description');
ok(/CensusRowsSection/.test(page) && /!tableSrcs\.length && gap/.test(page), 'census rows only in a gap');
ok(/setParams\(\(prev\) => \{ const next = new URLSearchParams\(prev\); next\.set\('source', id\)/.test(page), 'Choose key opens the Key Advisor');
process.exit(fail ? 1 : 0);
