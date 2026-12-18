// Probe rules follow saved and extra keys. Run: node scripts/test-proberules.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-rules-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/settings.ts', 'settings.mjs');
build('src/lib/keyProbe.ts', 'probe.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const { DEFAULT_SETTINGS } = await import(join(tmp, 'settings.mjs'));
const P = await import(join(tmp, 'probe.mjs'));

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const store = { 'keys/04-2025': { 'tcp:in_pan': 'csv:2 | ip' } };
let calls = [];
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
const written = () => calls.filter((c) => c.method === 'PATCH' && c.u.endsWith('/lib/vars/PULSE_PROBE_RULES')).map((c) => JSON.parse(JSON.parse(c.body).value));

const keys = store['keys/04-2025'];
const r = P.probeRulesFor(keys, ['json:mine']);
assert.equal(r[0], 'json:mine', 'extra first');
assert.ok(r.indexOf('json:mine') < r.indexOf('csv:2'), 'saved after extra');
assert.ok(r.includes('json:host'), 'built-ins');
assert.equal(new Set(r).size, r.length);
assert.ok(r.length <= 20);
assert.deepEqual(P.probeRulesFor(keys), P.probeRules(Object.values(keys)));

const extra = { '04-2025': ['json:mine'] };
const want = P.probeRulesFor(keys, extra['04-2025']);
const win = { startS: 1000, endS: 1300 };
const ext = D.extendPlan(['04-2025'], { window: win, nowS: 1100, extra });
calls = [];
await ext.find((s) => s.id === 'probe-vars-04-2025').run();
assert.deepEqual(written(), [want]);
await ext.find((s) => s.id === 'listen-window').run();
assert.deepEqual(store['setup/listen'].rules['04-2025'], want);

const lp = D.listenPlan(['04-2025'], [], DEFAULT_SETTINGS, { nowS: 1000 });
calls = [];
await lp.find((s) => s.id === 'probe-vars-04-2025').run();
await lp.find((s) => s.id === 'listen-window').run();
assert.deepEqual(store['setup/listen'].rules['04-2025'], P.probeRulesFor(keys, []));

const rp = D.probeRulePlan('04-2025', ['json:mine'], { window: win, nowS: 1100 });
assert.ok(rp.find((s) => s.id === 'probe-vars-04-2025').volatile);
assert.ok(rp.some((s) => s.id.startsWith('deploy')));
calls = [];
for (const s of rp.filter((x) => x.id === 'probe-vars-04-2025' || x.id === 'listen-window')) await s.run();
assert.deepEqual(written(), [want]);
assert.deepEqual(store['setup/listen'].rules['04-2025'], want);
assert.equal(store['setup/listen'].endS, 1300, 'end kept');
assert.deepEqual(D.probeRulePlan('04-2025', ['json:mine'], { window: win, nowS: 1300 }), []);
console.log('test-proberules: ok');
