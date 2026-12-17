// R1 (spec 080 D6 step 5): the final Deploy plan merges the chosen keys over keys/<group> read at run time. A failed
// read stops it (nothing is written), other saved rules are kept, each changed rule is remembered (spec 076), and a
// Deploy outside the guide (no `final`) keeps the unchanged / route-only checks. Run: node scripts/test-keys-final-merge.mjs
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-keys-final-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/fleetPlan.ts', 'fleet.mjs');
build('src/lib/settings.ts', 'settings.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const F = await import(join(tmp, 'fleet.mjs'));
const { DEFAULT_SETTINGS: S } = await import(join(tmp, 'settings.mjs'));

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const realFetch = globalThis.fetch;
let store = {};
let failKeys = false;
let calls = [];
globalThis.fetch = async (url, init) => {
  const method = (init && init.method) || 'GET';
  const u = String(url);
  const body = init && init.body != null ? String(init.body) : '';
  calls.push({ method, u, body });
  const kv = u.split('/kvstore/')[1];
  if (kv && method === 'GET') {
    if (failKeys && kv.startsWith('keys/')) return new Response('boom', { status: 500 });
    return kv in store ? new Response(JSON.stringify(store[kv]), { status: 200 }) : new Response('', { status: 404 });
  }
  if (kv && method === 'PUT') { store[kv] = JSON.parse(body); return new Response('{}', { status: 200 }); }
  if (u.includes('/version/commit')) return new Response('{"items":[{"commit":"abcdef123456"}]}', { status: 200 });
  if (method === 'GET') return new Response('{"items":[]}', { status: 200 });
  return new Response('{}', { status: 200 });
};
const writes = () => calls.filter((c) => c.method !== 'GET');
const pulseKeysPatch = () => calls.filter((c) => c.method === 'PATCH' && c.u.includes('/lib/vars/PULSE_KEYS'));

try {
  // Pure merge: other inputs' rules stay, an unchanged pick is not a change, 'auto' removes the rule.
  const m = D.mergeChosenKeys({ 'tcp:in_fw': 'kv:devname', 'syslog:in_b': 'ip' }, { 'syslog:in_a:tcp': 'host', 'syslog:in_b:tcp': 'ip' });
  assert.deepEqual(m.keys, { 'tcp:in_fw': 'kv:devname', 'syslog:in_b': 'ip', 'syslog:in_a': 'host' }, 'chosen keys merged over the saved ones');
  assert.deepEqual(m.changed, [{ input: 'syslog:in_a:tcp', spec: 'host', prev: 'auto' }], 'only a changed rule is a change');
  assert.deepEqual(D.mergeChosenKeys({ 'syslog:in_b': 'ip' }, { 'syslog:in_b:tcp': 'auto' }).keys, {}, 'auto removes the rule');

  // The keys-final step keeps the saved rules of sources the step did not measure.
  store = { 'keys/g1': { 'tcp:in_fw': 'kv:devname' } };
  const fin = D.deployPlan('g1', [], S, { keys: { 'syslog:in_a:tcp': 'host' } });
  calls = [];
  await fin.find((s) => s.id === 'keys-final').run();
  assert.deepEqual(JSON.parse(JSON.parse(pulseKeysPatch()[0].body).value), { 'tcp:in_fw': 'kv:devname', 'syslog:in_a': 'host' }, 'PULSE_KEYS keeps the other saved rules');
  assert.deepEqual(store['keys/g1'], { 'tcp:in_fw': 'kv:devname', 'syslog:in_a': 'host' }, 'keys/<group> keeps the other saved rules');

  // An empty choice (a group the step never measured) rewrites nothing away.
  store = { 'keys/g2': { 'tcp:in_fw': 'kv:devname' } };
  await D.deployPlan('g2', [], S, { keys: {} }).find((s) => s.id === 'keys-final').run();
  assert.deepEqual(store['keys/g2'], { 'tcp:in_fw': 'kv:devname' }, 'no chosen key: the saved keys stay as they are');

  // A failed read of keys/<group> stops the step before anything is written (never {} over the saved keys).
  store = { 'keys/g1': { 'tcp:in_fw': 'kv:devname' } };
  failKeys = true; calls = [];
  const fin2 = D.deployPlan('g1', [], S, { keys: { 'syslog:in_a:tcp': 'host' } });
  await assert.rejects(fin2.find((s) => s.id === 'keys-final').run(), 'a failed read of keys/<group> fails the step');
  assert.equal(writes().length, 0, 'nothing is PATCHed or PUT after a failed read');
  assert.deepEqual(store['keys/g1'], { 'tcp:in_fw': 'kv:devname' }, 'the saved keys are untouched');
  failKeys = false;

  // Spec 076: each changed rule is remembered after the deploy, so the counts split at the change.
  const rem = fin.find((s) => s.id === 'keys-remember');
  assert.ok(rem && rem.needs.includes('deploy') && rem.needs.includes('keys-final'), 'keys-remember runs after the deploy');
  store = {};
  await rem.run();
  const kc = store['keychanges/g1'];
  assert.ok(kc && kc['syslog:in_a:tcp'] && kc['syslog:in_a:tcp'].spec === 'host' && kc['syslog:in_a:tcp'].prev === 'auto', 'saveKeyChange recorded the change');

  // Fleet plan: the commit waits for keys-final; a target with no `final` (outside the guide) keeps 'unchanged'.
  const prev = { group: 'g1', inputs: [], filter: 'true', at: '2026-01-01T00:00:00Z', pack: D.PACK_VERSION, dataset: S.dataset, destination: S.destination };
  const withFinal = F.fleetPlan([{ group: 'g1', mode: 'all', inputs: [], prev, installed: D.PACK_VERSION, final: { keys: {} } }], S, { alerts: false, enabled: true });
  assert.ok(withFinal.steps.find((s) => s.id === 'g1/commit').needs.includes('g1/keys-final'), 'commit waits for keys-final');
  const noFinal = F.fleetPlan([{ group: 'g1', mode: 'all', inputs: [], prev, installed: D.PACK_VERSION }], S, { alerts: false, enabled: true });
  assert.equal(noFinal.lanes.find((l) => l.id === 'g1').unchanged, 'up to date', 'without final an up-to-date group stays unchanged');
  assert.ok(!noFinal.steps.some((s) => /keys-final|keys-remember/.test(s.id)), 'without final nothing writes PULSE_KEYS');
} finally {
  globalThis.fetch = realFetch;
  rmSync(tmp, { recursive: true, force: true });
}
console.log('test-keys-final-merge: ok');
