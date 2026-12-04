// keyPlan's final 'remember' step records the change in keychanges/<group> (mocked fetch).
// Run: node scripts/test-keyplan-remember.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-keyremember-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/deploy.ts'), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(tmp, 'deploy.mjs')}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error',
], { stdio: 'pipe' });
const D = await import(join(tmp, 'deploy.mjs'));

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const realFetch = globalThis.fetch;
const nowS = Math.floor(Date.now() / 1000);
const other = { input: 'http:in_other:cribl', spec: 'host', prev: 'auto', atS: nowS - 3600 };

function install({ failChange = false } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const method = (init && init.method) || 'GET';
    const u = String(url);
    calls.push({ method, u, body: init && init.body != null ? String(init.body) : '' });
    if (u.includes('/kvstore/keys/') && method === 'GET') return new Response(JSON.stringify({ items: [{ value: { 'tcp:in_fortigate': 'kv:devname' } }] }), { status: 200 });
    if (u.includes('/kvstore/keychanges/') && method === 'GET') return new Response(JSON.stringify({ items: [{ value: { [other.input]: other } }] }), { status: 200 });
    if (u.includes('/lib/vars/PULSE_KEYS') && method === 'GET') return new Response(JSON.stringify({ items: [{ label: 'Sender keys', tags: 'pulse' }] }), { status: 200 });
    if (u.includes('/kvstore/keychanges/') && method === 'PUT' && failChange) return new Response('no', { status: 500 });
    if (method === 'PATCH' || method === 'PUT') return new Response('{}', { status: 200 });
    return new Response(`unexpected ${method} ${u}`, { status: 500 });
  };
  return calls;
}

try {
  const steps = D.keyPlan('prod-eu', 'tcp:in_fortigate:tcp', 'host', {});
  assert.deepEqual(steps.map((s) => s.id), ['keys', 'commit', 'deploy', 'remember']);
  const rem = steps[3];
  assert.ok(rem.needs.includes('deploy') && !rem.volatile);

  let calls = install();
  await steps[0].run();
  const res = await rem.run();
  assert.equal(typeof res, 'string');
  const put = calls.find((c) => c.method === 'PUT' && c.u.includes('/kvstore/keychanges/prod-eu'));
  assert.ok(put, 'PUTs keychanges/prod-eu');
  const body = JSON.parse(put.body);
  const mine = body['tcp:in_fortigate:tcp'];
  assert.equal(mine.input, 'tcp:in_fortigate:tcp');
  assert.equal(mine.spec, 'host');
  assert.equal(mine.prev, 'kv:devname', 'prev is the rule stored before the change');
  assert.ok(Math.abs(mine.atS - nowS) <= 5);
  assert.equal(rem.atS, mine.atS, 'atS is exposed on the step');
  assert.deepEqual(body[other.input], other, 'other inputs keep their entries');

  calls = install({ failChange: true });
  const s2 = D.keyPlan('prod-eu', 'tcp:in_fortigate:tcp', 'host', {});
  await s2[0].run();
  await assert.rejects(s2[3].run(), /^Error: The key is applied; Pulse could not record when\.$/);
  assert.equal(calls.some((c) => c.method === 'DELETE'), false, 'the key write is not undone');
} finally {
  globalThis.fetch = realFetch;
}
console.log('keyplan-remember tests ok');
