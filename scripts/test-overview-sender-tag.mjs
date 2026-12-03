// R1: the Overview "Who stopped sending?" tag uses senderLabel, not the raw received name.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

const ov = strip(readFileSync(join(root, 'src/pages/Overview.tsx'), 'utf8'));
const card = ov.slice(ov.indexOf('Who stopped sending?'), ov.indexOf('Which source is losing senders?'));
ok(card.length > 0, 'found the Who stopped sending card');
ok(!/top=\{q1\.top\?\.asset\}/.test(ov), 'the card does not tag the received name (q1.top.asset)');
ok(/senderLabel\(q1\.top\.asset,\s*inventory\)/.test(ov), 'the longest-silent sender goes through senderLabel');
ok(/top=\{[^}\n]*\.label\}/.test(card) && !/top=\{q1\.top\?\.asset\}/.test(card), 'the tag text is the display label');
ok(/topReceived=\{[^}\n]*\.received\}/.test(card), 'the received name is passed beside the tag');

const ui = strip(readFileSync(join(root, 'src/components/ui.tsx'), 'utf8'));
const view = ui.slice(ui.indexOf('export function QuestionView'), ui.indexOf('export function Question('));
ok(/topReceived/.test(view) && /variant="body-xs-normal"/.test(view) && /color="subtle"/.test(view), 'QuestionView draws the received name in Text body-xs-normal color subtle');

const entry = join(root, 'node_modules/.tmp-sender-tag-entry.mjs');
const out = join(root, 'node_modules/.tmp-sender-tag-bundle.mjs');
writeFileSync(entry, [
  "export { QuestionView } from '../src/components/ui.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { createElement as h } from 'react';",
].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--jsx=automatic',
  '--loader:.css=empty', '--loader:.svg=empty', '--loader:.png=empty', '--log-level=error',
  '--define:window.CRIBL_API_URL="http://pulse.test/api/v1"', '--define:window.CRIBL_BASE_PATH="/"',
  '--define:process.env.NODE_ENV="production"',
  '--define:import.meta.env={"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  `--outfile=${out}`, '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'],
{ stdio: 'inherit' });
const mod = await import(`${out}?t=${Date.now()}`);
rmSync(entry, { force: true });
rmSync(out, { force: true });

const named = mod.renderToStaticMarkup(mod.h(mod.QuestionView, {
  question: 'Who stopped sending?', value: 1, unit: 'sender', top: 'ntp-paris-01', topReceived: 'ntp-01',
  to: '/senders?state=missing', onView: () => {},
}));
const plain = mod.renderToStaticMarkup(mod.h(mod.QuestionView, {
  question: 'Who stopped sending?', value: 1, unit: 'sender', top: 'plain-01',
  to: '/senders?state=missing', onView: () => {},
}));
const tag = named.match(/<span\b[^>]*data-size="sm"[^>]*>[\s\S]*?<\/span>/)?.[0] ?? '';
ok(tag.includes('ntp-paris-01') && !tag.replace('ntp-paris-01', '').includes('ntp-01'), 'named sender: the tag is the display name');
const note = named.match(/<span\b[^>]*body-xs-normal[^>]*>ntp-01<\/span>/) ?? named.match(/<span\b[^>]*>ntp-01<\/span>/);
ok(!!note && /body-xs-normal/.test(note[0]) && /foreground-subtle/.test(note[0]), 'named sender: ntp-01 sits beside the tag in Text body-xs-normal color subtle');
ok(named.indexOf('ntp-paris-01') < named.indexOf('>ntp-01<'), 'the display name comes before the received name');
ok(/plain-01/.test(plain) && !/body-xs-normal/.test(plain), 'no display name: the tag is the received name alone, with no secondary text');

if (fail) process.exit(1);
console.log('overview-sender-tag: ok');
