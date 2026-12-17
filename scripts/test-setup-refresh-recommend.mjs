#!/usr/bin/env node
// Spec 081 F7: first-run Setup page 1: the "Found while listening" block, the preselected period, no save before Next.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const entry = join(root, 'node_modules/.tmp-setup-recommend-entry.mjs');
const out = join(root, 'node_modules/.tmp-setup-recommend-bundle.mjs');
writeFileSync(entry, [
  "export { LoadChoiceBody, preselectLoad, foundText } from '../src/components/LoadChoiceModal.tsx';",
  "export { recommendRefresh } from '../src/lib/cadence.ts';",
  "export { runCensus } from '../src/lib/censusRun.ts';",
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
const { LoadChoiceBody, preselectLoad, recommendRefresh, runCensus, renderToStaticMarkup, MemoryRouter, h } = mod;

let fail = 0;
const ok = (c, m) => { console.log(`${c ? '✔' : '✘'} ${m}`); if (!c) fail++; };
const rc = { hour: 7, minute: 30, tz: 'UTC', allClear: false };
const render = (discovery) => renderToStaticMarkup(h(MemoryRouter, null, h(LoadChoiceBody, {
  value: 'fast', current: 'fast', ack: false, onAckChange() {}, onChange() {}, rollCall: rc, onRollCallChange() {}, groups: 1, sources: 1, census: [], discovery,
})));
const clean = { from: 'listen', senders: 2233, sendersBefore: 2500, changing: [], heartbeatsPerHour: 804000, workers: 6 };
const churn = { ...clean, changing: [{ worker_group: 'wg-prod', input: 'syslog:in_aruba', senders: 300 }] };

const a = render(clean).replace(/&#x27;/g, "'");
ok(a.includes('Found while listening: about 2,233 senders after your sender keys (2,500 before), about 804,000 heartbeats an hour from 6 worker processes.'), 'block shows senders, before, heartbeats an hour, worker processes');
ok(a.indexOf('Found while listening') < a.indexOf('Every 15 minutes'), 'block sits above the tiles');
ok(!a.includes('Still changing'), 'no changing line when nothing changes');
const b = render(churn);
ok(b.includes('Still changing: syslog:in_aruba (wg-prod, 300)') && /href="\/settings\/setup\?view=keys"[^>]*>Sender keys</.test(b), 'changing source is named with a link to Sender keys');
ok(!render(undefined).includes('Found while listening'), 'no block without a Listen discovery');

const rec = recommendRefresh(clean).period;
ok(preselectLoad(undefined, 'daily', clean) === rec && rec === 'fast', 'unset searchLoadChosenAt: the recommended period is preselected');
ok(preselectLoad('2026-01-01T00:00:00Z', 'daily', clean) === 'daily', 'searchLoadChosenAt set: the saved period stays');

// The census over the Listen window saves nothing: no KV write, only the search requests.
const calls = []; const puts = [];
const req = async (path, init) => {
  calls.push({ path, init });
  if (path.endsWith('/jobs')) return { items: [{ id: 'j1' }] };
  if (path.endsWith('/status')) return { items: [{ status: 'completed' }] };
  return '';
};
await runCensus('pulse_metrics', { window: { startS: 1765700000, endS: 1765700300 }, req, kvGet: async (_k, f) => f, kvPut: async (...x) => { puts.push(x); }, sleep: async () => {}, demo: false });
const created = calls.find((c) => c.path.endsWith('/jobs'));
ok(created && created.init.json.query.includes('1765700000') && created.init.json.query.includes('1765700300'), 'census query carries the Listen window');
ok(puts.length === 0 && calls.every((c) => /\/search\//.test(c.path)), 'no KV write and no non-search call (nothing saves searchLoad)');

const src = readFileSync(join(root, 'src/pages/Setup.tsx'), 'utf8');
const at = src.indexOf('Spec 081 D10/D11');
const block = src.slice(at, src.indexOf('const pickLoad = picked', at) + 120);
ok(/discoveryFromListen/.test(src) && /preselectLoad\(settings\.searchLoadChosenAt/.test(src), 'Setup builds discoveryFromListen and preselects on searchLoadChosenAt');
ok(!/saveLoad|saveLoadChoice|setSettings/.test(block), 'the census and preselect code never saves or sets settings');
const saves = src.split('\n').filter((l) => /saveLoad\(|saveLoadChoice\(/.test(l));
ok(saves.every((l) => !/preselect|recommendRefresh|listenDisc/.test(l)), 'no save line uses the recommendation');
process.exit(fail ? 1 : 0);
