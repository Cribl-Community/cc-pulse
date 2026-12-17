#!/usr/bin/env node
// Spec 078 F3: the load picker with a sender census. Server-renders LoadChoiceBody with an injected census of 4,000,
// 12,000 and 60,000 senders (and one with a suspect source), and checks the senders-seen line, the per-tile verdict,
// the single Recommended Tag, Economy disabled above its ceiling, and that the recommendation never sets the load.
// Same technique as scripts/test-load-picker-render.mjs. Run: node scripts/test-load-picker-census.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-picker-census-entry.mjs');
const out = join(root, 'node_modules/.tmp-picker-census-bundle.mjs');
writeFileSync(entry, [
  "export { LoadChoiceBody, dailyOff as economyOff } from '../src/components/LoadChoiceModal.tsx';",
  "export { loadVerdict, recommendLoad, LOAD_CEILING } from '../src/lib/cadence.ts';",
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
const { LoadChoiceBody, economyOff, loadVerdict, recommendLoad, renderToStaticMarkup, MemoryRouter, h } = mod;

let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '✔' : '✘'} ${msg}`); if (!cond) fail++; };
const rc = { hour: 7, minute: 30, tz: 'UTC', allClear: false };
const src = (input, senders, suspect = false) => ({ worker_group: 'default', input, senders, perMinute: suspect ? senders / 10 : senders, churn: suspect ? 10 : 1, srcs: [{ asset_src: 'host', senders }], suspect });
let changes = 0;
const render = (census, value = 'fast') => renderToStaticMarkup(h(MemoryRouter, null, h(LoadChoiceBody, {
  value, current: value, ack: false, onAckChange() {}, onChange() { changes++; }, rollCall: rc, onRollCallChange() {}, groups: 1, sources: 1, census,
})));
const count = (s, re) => (s.match(re) ?? []).length;
// The radio input of a tile, found by its value; true when it carries the disabled attribute.
const inputOf = (s, id) => new RegExp(`<input[^>]*value="${id}"[^>]*>`).exec(s)?.[0] ?? '';
const disabled = (s, id) => /\sdisabled(=""|\s|>|\/)/.test(inputOf(s, id));

for (const n of [4000, 12000, 60000]) {
  const html = render([src('in_syslog', n)]);
  ok(html.includes(`Senders seen in the last hour: about ${n.toLocaleString('en-US')} senders`), `${n}: the senders-seen line`);
  ok(count(html, /Recommended for about/g) === 1, `${n}: exactly one Recommended for about N senders Tag`);
  for (const id of ['daily', 'hourly', 'fast', 'standard']) {
    const text = loadVerdict(id, n).text;
    ok(html.includes(text.replace(/'/g, '&#x27;')), `${n}: the ${id} tile shows its loadVerdict text`);
  }
  ok(inputOf(html, 'daily') !== '', `${n}: the Economy radio input renders`);
  ok(disabled(html, 'daily') === (n > 10000), `${n}: Economy ${n > 10000 ? 'disabled' : 'enabled'}`);
  ok(economyOff(n) === (n > 10000), `${n}: economyOff`);
  ok(!disabled(html, 'fast') && !disabled(html, 'hourly'), `${n}: Every 15 minutes and Every hour stay enabled`);
  if (n > 10000) ok(html.includes('Not available above 10,000 senders'), `${n}: the reason Economy is off is visible`);
  if (n > 50000) ok(/href="\/sender-names"/.test(html) && html.includes('beyond what one Pulse count can hold'), `${n}: beyond: a warning and a link to Sender names`);
  else ok(!/href="\/sender-names"/.test(html), `${n}: no Sender names link without a suspect or beyond`);
}
const rec4 = recommendLoad([src('in_syslog', 4000)]).load;
const rec12 = recommendLoad([src('in_syslog', 12000)]).load;
const tagTile = (html) => /<input[^>]*value="([a-z]+)"[\s\S]*?Recommended for about/.exec(html.slice(html.lastIndexOf('<input', html.indexOf('Recommended for about'))))?.[1];
ok(tagTile(render([src('in_syslog', 4000)])) === rec4, `4,000: the Tag sits on the recommended tile (${rec4})`);
ok(tagTile(render([src('in_syslog', 12000)])) === rec12, `12,000: the Tag sits on the recommended tile (${rec12})`);

// Suspect source: the why text first, then the clean count, and a Sender names link.
const mixed = [src('in_wef', 24800, true), src('in_syslog', 230)];
const why = recommendLoad(mixed).why;
const hm = render(mixed);
const wi = hm.indexOf(why.slice(0, 40)), si = hm.indexOf('Senders seen in the last hour');
ok(wi >= 0 && si > wi, 'suspect: the why text comes before the senders-seen line');
ok(hm.includes('Senders seen in the last hour: about 230 senders'), 'suspect: the clean count');
ok(/href="\/sender-names"[^>]*>Sender names</.test(hm), 'suspect: a link to Sender names');
ok(count(hm, /Recommended for about 230 senders/g) === 1, 'suspect: the Tag names the clean count, once');

// No census: as before.
const none = render([]);
ok(!none.includes('Senders seen in the last hour') && !none.includes('Recommended for about'), 'no census: no senders line, no count Tag');
ok(count(none, />Recommended</g) === 1 && !disabled(none, 'daily'), 'no census: the plain Recommended Tag, Economy enabled');
ok(changes === 0, 'rendering with a census never calls onChange');

// Advice only: no code writes searchLoad from recommendLoad output.
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) ? [p] : []; });
const writers = walk(join(root, 'src')).filter((f) => {
  const s = readFileSync(f, 'utf8');
  return /recommendLoad\(/.test(s) && /searchLoad\s*:\s*[^,}]*\b(rec|known|recommended|recommendLoad)\b/.test(s);
});
ok(writers.length === 0, `no code writes searchLoad from recommendLoad (${writers.join(', ') || 'none'})`);
const modal = readFileSync(join(root, 'src/components/LoadChoiceModal.tsx'), 'utf8');
ok(!/onChange\((recommended|rec\.|known)/.test(modal) && !/setLoad\((recommended|rec\.|known)/.test(modal), 'the picker never selects the recommended tile on its own');

console.log(fail ? `\nload picker census: ${fail} failure(s)` : '\nload picker census OK');
process.exit(fail ? 1 : 0);
