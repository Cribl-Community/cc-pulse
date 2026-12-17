#!/usr/bin/env node
// Spec 081 F5: the refresh picker: tile order, the Recommended Tag, Once a day disabled by refreshVerdict, wording.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-refresh-picker-entry.mjs');
const out = join(root, 'node_modules/.tmp-refresh-picker-bundle.mjs');
writeFileSync(entry, [
  "export { LoadChoiceBody } from '../src/components/LoadChoiceModal.tsx';",
  "export { refreshVerdict } from '../src/lib/cadence.ts';",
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
const { LoadChoiceBody, refreshVerdict, renderToStaticMarkup, MemoryRouter, h } = mod;

let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const rc = { hour: 7, minute: 30, tz: 'UTC', allClear: false };
const render = (discovery) => renderToStaticMarkup(h(MemoryRouter, null, h(LoadChoiceBody, {
  value: 'fast', current: 'fast', ack: false, onAckChange() {}, onChange() {}, rollCall: rc, onRollCallChange() {}, groups: 1, sources: 1, census: [], discovery,
})));
const disc = (senders) => ({ from: 'listen', senders, changing: [], heartbeatsPerHour: senders * 12, workers: 2 });

const plain = render(undefined);
const labels = ['Every 15 minutes', 'Every hour', 'Every 6 hours', 'Once a day', 'Every 5 minutes (experimental)'];
const pos = labels.map((l) => plain.indexOf(l));
ok(pos.every((p, i) => p >= 0 && (i === 0 || p > pos[i - 1])), 'tiles in order: 15 min, hour, 6 hours, daily, 5 min');
ok(plain.indexOf('Advanced') < pos[4] && plain.indexOf('Advanced') > pos[3], 'Every 5 minutes sits under Advanced');
ok(plain.includes('00:05, 06:05, 12:05 and 18:05'), 'Every 6 hours shows when it runs');
ok(plain.includes('Volume doesn&#x27;t change Search cost'), 'volume line under the tiles');

const big = render(disc(12000));
ok(/Recommended for about 12,000 senders/.test(big), 'Tag with the sender count');
const heavy = { from: 'listen', senders: 50000, changing: [], heartbeatsPerHour: 50000 * 20 * 60, workers: 20 };
const over = render(heavy);
const verdict = refreshVerdict('daily', heavy);
ok(verdict.level === 'over' && over.includes(verdict.text), 'Once a day shows its refreshVerdict text');
ok(/<input[^>]*value="daily"[^>]*disabled/.test(over) || /<input[^>]*disabled[^>]*value="daily"/.test(over), 'Once a day disabled when over');

ok(!existsSync(join(root, 'src/components/EconomyFields.tsx')) && existsSync(join(root, 'src/components/RollCallFields.tsx')), 'RollCallFields rename');
for (const f of ['LoadChoiceModal.tsx', 'RollCallFields.tsx']) {
  ok(!/Search load|Economy/.test(readFileSync(join(root, 'src/components', f), 'utf8')), `${f}: no "Search load" or "Economy"`);
}
const walk = (d) => readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
ok(!walk('src').some((p) => /\.tsx?$/.test(p) && /EconomyFields/.test(readFileSync(join(root, p), 'utf8'))), 'no EconomyFields import left');
process.exit(fail ? 1 : 0);
