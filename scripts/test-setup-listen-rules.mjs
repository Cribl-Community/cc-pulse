// R1 (spec 090 A2/A3): Setup's Listen saves the probe rules in KV setup/listen, so a key saved later is not measured.
// Run: node scripts/test-setup-listen-rules.mjs
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-setup-rules-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/settings.ts', 'settings.mjs');
build('src/lib/keyProbe.ts', 'probe.mjs');
build('src/lib/listenStep.ts', 'listen.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const { DEFAULT_SETTINGS } = await import(join(tmp, 'settings.mjs'));
const P = await import(join(tmp, 'probe.mjs'));
const L = await import(join(tmp, 'listen.mjs'));
rmSync(tmp, { recursive: true, force: true });

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const store = { 'keys/04-2025': { 'tcp:in_pan': 'csv:2 | ip' }, 'keys/wg-dc': { 'syslog:in_custom': 'json:host' } };
const calls = [];
globalThis.fetch = async (url, init) => {
  const method = (init && init.method) || 'GET';
  const u = String(url);
  const body = init && init.body != null ? String(init.body) : '';
  calls.push({ method, u, body });
  const kv = u.split('/kvstore/')[1];
  if (kv && method === 'GET') return kv in store ? new Response(JSON.stringify(store[kv]), { status: 200 }) : new Response('', { status: 404 });
  if (kv && method === 'PUT') { store[kv] = JSON.parse(body); return new Response('{}', { status: 200 }); }
  if (u.includes('/version/commit')) return new Response('{"items":[{"commit":"abcdef123456"}]}', { status: 200 });
  if (method === 'GET') return new Response('{"items":[]}', { status: 200 });
  return new Response('{}', { status: 200 });
};

// The plan Setup's Listen step runs: two ticked groups, each with its own sources, one shared window.
const targets = [{ group: '04-2025', inputs: ['tcp:in_pan'] }, { group: 'wg-dc', inputs: ['syslog:in_custom'] }];
const fresh = L.newListenWindow(1000, targets.map((t) => t.group));
const plan = D.setupListenPlan(targets, DEFAULT_SETTINGS, fresh);
assert.equal(plan.filter((s) => s.id === 'dataset').length, 1, 'one shared dataset step');
assert.equal(plan[0].id, 'dataset', 'dataset first');
assert.equal(plan.filter((s) => s.id === 'listen-window').length, 1, 'one listen-window step');
assert.equal(plan[plan.length - 1].id, 'listen-window', 'listen-window last');
assert.ok(plan.some((s) => s.id === 'probe-vars-04-2025') && plan.some((s) => s.id === 'probe-vars-wg-dc'), 'probe vars on each group');

for (const s of plan.filter((x) => x.id.startsWith('probe-vars-') || x.id === 'listen-window')) await s.run();
const saved = store['setup/listen'];
const want = { '04-2025': P.probeRulesFor(store['keys/04-2025'], []), 'wg-dc': P.probeRulesFor(store['keys/wg-dc'], []) };
assert.equal(saved.startS, 1000);
assert.equal(saved.endS, 1300, 'a 5-minute window');
assert.deepEqual(saved.groups, ['04-2025', 'wg-dc'], 'the window names the groups (a reload resumes on them)');
assert.deepEqual(saved.rules, want, 'KV setup/listen records the rules each group probed');
assert.deepEqual(fresh.rules, want, 'the window the step goes on with carries the same rules');
const rulesPatched = calls.filter((c) => c.method === 'PATCH' && c.u.endsWith('/lib/vars/PULSE_PROBE_RULES'))
  .map((c) => [c.u.split('/m/')[1].split('/')[0], JSON.parse(JSON.parse(c.body).value)]);
assert.deepEqual(Object.fromEntries(rulesPatched), want, 'the rules saved are the ones written to PULSE_PROBE_RULES');

// A3 on the real path: a key saved after this listen (kv:devid) is not measured; a probed one is.
const totals = [{ worker_group: 'wg-dc', input: 'syslog:in_custom', events: 600, slots: 2, asset_src: 'host' }];
const rows = [{ worker_group: 'wg-dc', input: 'syslog:in_custom', rule: 'host', senders: 4, events: 600, sender_slots: 8, port_values: 0, ip_values: 0 }];
const [src] = P.sourceKeys(rows, totals, { 'wg-dc/syslog:in_custom': 'kv:devid' }, [], true, { probed: saved.rules });
assert.equal(src.options.find((o) => o.rule === 'kv:devid')?.measured, false, 'kv:devid saved later: not measured');
assert.equal(src.options.find((o) => o.rule === 'host')?.measured, true, 'a probed rule: measured');

// SetupListen runs this plan and keeps no window step of its own that drops the rules.
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const listenSrc = strip(readFileSync(join(root, 'src/components/SetupListen.tsx'), 'utf8'));
assert.ok(/setupListenPlan\(targets, settings, fresh, \{ extra: extraRules \}\)/.test(listenSrc), 'SetupListen runs setupListenPlan with the window it goes on with and the drawer\'s rules');
assert.ok(/measurePlan\(startGroups, \{[^}]*extra: extraRules/.test(listenSrc), 'SetupListen\'s measure plan carries the drawer\'s rules too');
assert.ok(!/saveListenWindow|listenPlan\(/.test(listenSrc), 'SetupListen does not save a window of its own');
console.log('test-setup-listen-rules: ok');
