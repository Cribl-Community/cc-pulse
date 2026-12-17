#!/usr/bin/env node
// Spec 046 R1, acceptance 9: render tests for the load picker (src/components/LoadChoiceModal.tsx).
// Advanced is collapsed for a `fast` install and open for a `standard` one; the warning Alert and the checkbox show
// with every 5 minutes chosen; Save / Next stay off until the box is ticked. Same technique as scripts/test-ui.mjs
// (esbuild bundle, react-dom/server, no DOM library). Run: node scripts/test-load-picker-render.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-picker-entry.mjs');
const out = join(root, 'node_modules/.tmp-picker-bundle.mjs');
writeFileSync(entry, [
  "export { LoadChoiceBody, loadBlocked } from '../src/components/LoadChoiceModal.tsx';",
  "export { RollCallFields as EconomyFields } from '../src/components/RollCallFields.tsx';",
  "export { renderToStaticMarkup } from 'react-dom/server';",
  "export { createElement as h } from 'react';",
].join('\n'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [entry, '--bundle', '--platform=node', '--format=esm', '--jsx=automatic',
  '--loader:.css=empty', '--loader:.svg=empty', '--loader:.png=empty', '--log-level=error', '--define:window.CRIBL_API_URL="http://pulse.test/api/v1"',
  '--define:window.CRIBL_BASE_PATH="/"', '--define:process.env.NODE_ENV="production"',
  '--define:import.meta.env={"DEV":false,"PROD":true,"MODE":"test","BASE_URL":"/"}',
  `--outfile=${out}`, '--banner:js=import { createRequire } from "node:module"; const require = createRequire(import.meta.url);'], { stdio: 'inherit' });
let mod;
try { mod = await import(`${out}?t=${Date.now()}`); } finally { rmSync(entry, { force: true }); rmSync(out, { force: true }); }
const { LoadChoiceBody, loadBlocked, renderToStaticMarkup, h } = mod;

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const rc = { hour: 7, minute: 30, tz: 'America/New_York', allClear: false };
const body = (value, current, ack = false) => renderToStaticMarkup(h(LoadChoiceBody, { value, current, ack, onAckChange() {}, onChange() {}, rollCall: rc, onRollCallChange() {}, groups: 2, sources: 5 }));
const advanced = (s) => /<button[^>]*aria-expanded="(true|false)"[^>]*>(?:(?!<\/button>)[\s\S])*Advanced/.exec(s)?.[1];

const fast = body('fast', 'fast');
ok(advanced(fast) === 'false', 'a fast install: Advanced is collapsed');
ok(advanced(body('standard', 'standard')) === 'true', 'a standard install: Advanced opens on its own');
ok(advanced(body('fast', undefined)) === 'false', 'no stored load, fast chosen: collapsed');
ok(!fast.includes('I understand every 5 minutes is experimental'), 'fast chosen: no experimental checkbox');
const std = body('standard', 'standard');
ok(std.includes('I understand every 5 minutes is experimental') && std.includes('Use every 15 minutes'), 'standard chosen: the checkbox and Use every 15 minutes');
ok(std.includes('Experimental'), 'standard chosen: the Experimental Tag and Alert');
ok(/about 3× every 15 minutes/.test(std), 'standard tile: the cost next to the recommended load, about 3×');
ok(/about 16 minutes sooner than every 15 minutes/.test(std), 'standard tile: the gain, from alertDelayMaxS');
ok(fast.includes('Recommended'), 'the Recommended Tag renders');
const daily = body('daily', 'daily');
ok(daily.includes('Send the roll call at') && daily.includes('Time zone') && daily.includes('America/New_York'), 'Economy chosen: time and zone fields, zone shown');
ok(!daily.includes('your browser'), 'Economy: no "your browser\'s time zone" helper');
ok(loadBlocked('standard', false) === true && loadBlocked('standard', true) === false, 'Save / Next: off for standard until ticked');
ok(['fast', 'hourly', 'daily'].every((l) => loadBlocked(l, false) === false), 'Save / Next: never blocked for the other loads');
const src = readFileSync(join(root, 'src/components/LoadChoiceModal.tsx'), 'utf8');
ok(/disabled=\{busy \|\| loadBlocked\(load, ack\)\}/.test(src), 'the Modal Save button uses loadBlocked');
const setup = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
const fleet = readFileSync(join(root, 'src/components/FleetRunner.tsx'), 'utf8');
ok(/nextDisabled: loadBlocked\(pickLoad, pickAck\)/.test(setup) && /disabled=\{intro\.nextDisabled\}/.test(fleet), 'first-deploy page: Next uses loadBlocked');
const alerts = readFileSync(join(root, 'src/pages/Alerts.tsx'), 'utf8');
ok(/setExpPick\(l\); return;/.test(alerts) && /if \(e\.target\.checked\) \{ upd\(\{ searchLoad: expPick \}\)/.test(alerts), 'Settings → Alerts: choosing 5 minutes saves nothing until the box is ticked');

console.log(fail ? `\nload picker render: ${fail} failure(s)` : '\nload picker render OK');
process.exit(fail ? 1 : 0);
