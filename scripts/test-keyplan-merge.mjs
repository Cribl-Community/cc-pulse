// T1: Apply must not wipe other sources when the Advisor opened with current = {}.
// keyPlan's run re-reads app KV keys/<group> and merges the one change with nextKeys.
// The Advisor does not offer Apply, and does not seed the rule field, until that map has loaded.
// Run: node scripts/test-keyplan-merge.mjs
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-keyplan-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/deploy.ts'), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(tmp, 'deploy.mjs')}`,
  '--define:import.meta.env.BASE_URL="/"',
  '--define:import.meta.env.DEV=false',
  '--log-level=error',
], { stdio: 'pipe' });
const D = await import(join(tmp, 'deploy.mjs'));

const stored = {
  'tcp:in_pan_traffic': 'csv:2 | ip',
  'tcp:in_fortigate': 'kv:devname | ip',
};

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const realFetch = globalThis.fetch;

function install(opts = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const method = (init && init.method) || 'GET';
    const u = String(url);
    const body = init && init.body != null ? String(init.body) : '';
    calls.push({ method, u, body });
    if (opts.failKeys && u.includes('/kvstore/keys/') && method === 'GET') {
      return new Response('nope', { status: 500 });
    }
    if (u.includes('/kvstore/keys/') && method === 'GET') {
      return new Response(JSON.stringify({ items: [{ value: stored }] }), { status: 200 });
    }
    if (u.includes('/lib/vars/PULSE_KEYS') && method === 'GET') {
      return new Response(JSON.stringify({ items: [{ label: 'Sender keys', tags: 'pulse' }] }), { status: 200 });
    }
    if (method === 'PATCH' || method === 'PUT') return new Response('{}', { status: 200 });
    return new Response(`unexpected ${method} ${u}`, { status: 500 });
  };
  return calls;
}

function written(calls) {
  const patch = calls.find((c) => c.method === 'PATCH' && c.u.includes('/lib/vars/PULSE_KEYS'));
  const put = calls.find((c) => c.method === 'PUT' && c.u.includes('/kvstore/keys/prod-eu'));
  assert.ok(patch, 'PULSE_KEYS is patched');
  assert.ok(put, 'keys/<group> is written');
  const fromVar = JSON.parse(JSON.parse(patch.body).value);
  const fromKv = JSON.parse(put.body);
  assert.deepEqual(fromVar, fromKv, 'the pack variable and the KV master copy are the same map');
  return fromKv;
}

try {
  let calls = install();
  const steps = D.keyPlan('prod-eu', 'syslog:in_syslog:tcp', 'kv:devname', {});
  const keysStep = steps.find((s) => s.id === 'keys');
  assert.ok(keysStep, 'keyPlan has a keys step');
  assert.equal(await keysStep.run(), 'variable set');
  const merged = written(calls);
  assert.equal(merged['tcp:in_pan_traffic'], 'csv:2 | ip', 'current {} keeps the PAN source');
  assert.equal(merged['tcp:in_fortigate'], 'kv:devname | ip', 'current {} keeps the FortiGate source');
  assert.equal(merged['syslog:in_syslog'], 'kv:devname', 'the one change is merged in');
  assert.equal(Object.keys(merged).length, 3, 'no other source is dropped or invented');
  assert.equal(calls[0].method, 'GET');
  assert.ok(calls[0].u.includes('/kvstore/keys/prod-eu'), 'the run re-reads keys/<group> before it writes');

  calls = install();
  const stale = { 'tcp:in_pan_traffic': 'host', 'tcp:in_gone': 'none' };
  const staleSteps = D.keyPlan('prod-eu', 'syslog:in_syslog:tcp', 'kv:devname', stale);
  assert.equal(await staleSteps.find((s) => s.id === 'keys').run(), 'variable set');
  const ignored = written(calls);
  assert.equal(ignored['tcp:in_pan_traffic'], 'csv:2 | ip', 'a stale current does not overwrite a stored source');
  assert.equal(ignored['tcp:in_fortigate'], 'kv:devname | ip', 'a partial current does not drop a stored source');
  assert.equal(ignored['tcp:in_gone'], undefined, 'a key that exists only on current is not written');
  assert.equal(ignored['syslog:in_syslog'], 'kv:devname');

  calls = install({ failKeys: true });
  const failed = D.keyPlan('prod-eu', 'syslog:in_syslog:tcp', 'kv:devname', {});
  await assert.rejects(failed.find((s) => s.id === 'keys').run(), 'a failed key read does not write');
  assert.equal(calls.some((c) => c.method === 'PUT' || c.method === 'PATCH'), false, 'a failed read does not patch PULSE_KEYS');
} finally {
  globalThis.fetch = realFetch;
}

const id = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
const startKa = id.indexOf('function KeyAdvisor');
const page = id.slice(0, startKa);
// Spec 090 B1: the rule box lives in KeyRuleEditor.tsx, rendered inside KeyAdvisor (the editor is read last).
const adv = id.slice(startKa, id.indexOf('\nfunction ', startKa + 10)) + readFileSync(join(root, 'src/components/KeyRuleEditor.tsx'), 'utf8');

assert.doesNotMatch(page, /current=\{savedKeys\?\.\[open\.group\] \?\? \{\}\}/, 'the Advisor is not opened with current = {} while keys are loading');
assert.match(page, /current=\{savedKeys \? \(savedKeys\[open\.group\] \?\? \{\}\) : undefined\}/, 'a missing load passes undefined, not an empty map');
assert.ok(page.includes('openAdvisor(s, r.samples)'), 'a Check verdict still opens the Advisor before keys are ready');

assert.ok(adv.includes('setSpec(keyFor(current, src.input))'), 'the rule field is initialized from the loaded keys');
assert.ok(adv.includes('specReady'), 'Apply waits until the rule has been seeded from the loaded keys');
assert.ok(adv.includes('Loading saved sender keys…'), 'the Advisor shows a loading state until keys are loaded');
assert.ok(adv.includes('Apply stays off until the keys for this group load'), 'a failed key load does not offer Apply');
const planAt = adv.indexOf('<PlanRunner');
const readyAt = adv.indexOf('specReady && current');
assert.ok(planAt > readyAt && readyAt > 0, 'PlanRunner (Apply) is rendered only once the group keys are loaded');
assert.ok(adv.includes("disabled={!specReady}"), 'the rule field stays disabled until keys are loaded');

const runSrc = readFileSync(join(root, 'src/lib/deploy.ts'), 'utf8');
const planFn = runSrc.slice(runSrc.indexOf('export function keyPlan'), runSrc.indexOf('export function keyPlan') + 1200);
const runBody = planFn.slice(planFn.indexOf('run: async'));
assert.ok(runBody.includes('loadKeys(group)'), 'the keys step re-reads keys/<group> at run time');
assert.ok(runBody.includes('nextKeys(stored'), 'the keys step merges the change into the stored map');
assert.ok(!runBody.includes('JSON.stringify(next)') && !runBody.includes('JSON.stringify(current)') && !runBody.includes('JSON.stringify(preview)'), 'the keys step does not write the current passed in from the page');

console.log('keyplan-merge tests ok');
