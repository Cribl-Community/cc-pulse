// F5: Listen plan (Stream-only), extend plan, final deploy plan clears the probe. Run: node scripts/test-listen-plan.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-listen-'));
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
const realFetch = globalThis.fetch;
const store = {};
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
  if (method === 'GET' && u.includes('/routes/default')) return new Response('{"items":[{"id":"default","routes":[]}]}', { status: 200 });
  if (method === 'GET') return new Response('{"items":[]}', { status: 200 });
  return new Response('{}', { status: 200 });
};
const varPatch = (id) => calls.filter((c) => c.method === 'PATCH' && c.u.includes(`/lib/vars/${id}`));
const val = (c) => JSON.parse(c.body).value;
const S = DEFAULT_SETTINGS;

try {
  const keys = { 'tcp:in_pan': 'csv:2 | ip' };
  const plan = D.listenPlan(['g1'], [], S, { nowS: 1000, keys: { g1: keys } });
  const text = JSON.stringify(plan.map((s) => [s.id, s.title, s.detail]));
  assert.ok(!/saved|alert|roll ?call|lookup|rollup/i.test(text), 'no saved search, alert, roll call or rollup step');
  assert.ok(plan.some((s) => s.id.startsWith('route')) && plan.some((s) => s.id.startsWith('pack')), 'pack and route');
  assert.ok(plan.some((s) => s.id.startsWith('commit')) && plan.some((s) => s.id.startsWith('deploy')), 'commit/deploy');
  // R2: on a fresh org the route's output and the dataset listenQuery reads don't exist yet; the Listen plan makes them.
  const ds = plan.find((s) => s.id === 'dataset'), dest = plan.find((s) => s.id === 'dest-g1'), route = plan.find((s) => s.id === 'route-g1');
  assert.ok(ds && dest, 'Listen plan has the Lake dataset and destination steps');
  assert.ok(plan.indexOf(ds) < plan.indexOf(dest) && plan.indexOf(dest) < plan.indexOf(route), 'dataset, then destination, then route');
  assert.ok(dest.needs.includes('dataset') && route.needs.includes('dest-g1'), 'the route waits for the destination, which waits for the dataset');
  assert.equal(plan.filter((s) => s.id === 'dataset').length, 1, 'one dataset step');
  calls = [];
  await ds.run();
  const dsPost = calls.find((c) => c.method === 'POST' && c.u.includes('/products/lake/lakes/default/datasets'));
  assert.ok(dsPost && JSON.parse(dsPost.body).id === S.dataset, `missing dataset ${S.dataset} is created`);
  calls = [];
  await dest.run();
  const destPost = calls.find((c) => c.method === 'POST' && c.u.includes('/m/g1/system/outputs'));
  assert.ok(destPost, 'missing destination is created on the group');
  const destBody = JSON.parse(destPost.body);
  assert.equal(destBody.id, S.destination);
  assert.equal(destBody.destPath, S.dataset, 'the destination writes the dataset listenQuery reads');
  calls = [];
  await route.run();
  const routePatch = calls.find((c) => c.method === 'PATCH' && c.u.includes('/m/g1/routes/default'));
  assert.ok(routePatch && JSON.parse(routePatch.body).routes[0].output === S.destination, 'route output = that destination');
  const two = D.listenPlan(['g1', 'g2'], [], S, { nowS: 1000, keys: { g1: keys, g2: keys } });
  assert.equal(two.filter((s) => s.id === 'dataset').length, 1, 'the dataset step is shared by the groups');
  assert.ok(two.some((s) => s.id === 'dest-g2') && two.find((s) => s.id === 'route-g2').needs.includes('dest-g2'), 'a destination per group');
  calls = [];
  await plan.find((s) => s.id.startsWith('probe-vars')).run();
  assert.equal(val(varPatch('PULSE_PROBE_UNTIL')[0]), '1300', 'until = now + 300');
  assert.deepEqual(JSON.parse(val(varPatch('PULSE_PROBE_RULES')[0])), P.probeRules(Object.values(keys)), 'rules = probeRules(PULSE_KEYS)');
  assert.ok(calls.every((c) => !c.u.includes('/search/')), 'Stream side only');
  calls = [];
  await plan.find((s) => s.id === 'listen-window').run();
  const { rules: listenRules, ...win0 } = await D.loadListenWindow();
  assert.ok(Array.isArray(listenRules?.g1), 'the listen window records the rules per group');
  assert.deepEqual(win0, { startS: 1000, endS: 1300 }, 'window in setup/listen');
  assert.ok(calls.some((c) => c.method === 'PUT' && c.u.endsWith('/kvstore/setup/listen')), 'KV key setup/listen');

  // R5: an ended window cannot be extended (its end + 10 min may already be past): the step fails and writes nothing.
  for (const nowS of [1300, 1301, 1000 + 3600 * 5]) {
    const late = D.extendPlan(['g1'], { nowS });
    calls = [];
    await assert.rejects(() => late[0].run(), /ended at .* start listening again/, `no extend of a window that ended (now ${nowS})`);
    await assert.rejects(() => late.find((s) => s.id === 'listen-window').run(), /ended at/, 'nor a KV record of one');
    assert.equal(calls.filter((c) => c.method !== 'GET').length, 0, 'an ended window: no PATCH, no KV write');
    assert.deepEqual({ ...(await D.loadListenWindow()), rules: undefined }, { startS: 1000, endS: 1300, rules: undefined }, 'the ended window stays as it was');
  }

  const ext = D.extendPlan(['g1'], { nowS: 1100 });
  assert.deepEqual(ext.map((s) => s.id.replace(/-g1$/, '')).slice(0, 3), ['probe-vars', 'commit', 'deploy']);
  calls = [];
  await ext[0].run();
  assert.equal(val(varPatch('PULSE_PROBE_UNTIL')[0]), '1900', '+600');
  await ext.find((s) => s.id === 'listen-window').run();
  assert.deepEqual({ ...(await D.loadListenWindow()), rules: undefined }, { startS: 1000, endS: 1900, rules: undefined });
  {
    // The end is worked out once: a deploy that runs past the old end still records what was written.
    let clock = 1290;
    const slow = D.extendPlan(['g1'], { window: { startS: 1000, endS: 1300 }, get nowS() { return clock; } });
    calls = [];
    await slow[0].run();
    clock = 1400;
    await slow.find((s) => s.id === 'listen-window').run();
    assert.equal(val(varPatch('PULSE_PROBE_UNTIL')[0]), '1900');
    assert.deepEqual({ ...(await D.loadListenWindow()), rules: undefined }, { startS: 1000, endS: 1900, rules: undefined }, 'the KV record matches the variable written');
  }
  assert.equal(D.extendedEndS({ startS: 1000, endS: 4300 }), 4600, 'capped at start + 3600');
  assert.equal(D.extendedEndS({ startS: 1000, endS: 4600 }), 4600);

  const fin = D.deployPlan('g1', [], S, { keys });
  calls = [];
  await fin.find((s) => s.id === 'keys-final').run();
  assert.deepEqual(JSON.parse(val(varPatch('PULSE_KEYS')[0])), keys);
  assert.equal(val(varPatch('PULSE_PROBE_UNTIL')[0]), '0');
  assert.equal(D.deployPlan('g1', [], S).some((s) => s.id === 'keys-final'), false, 'plain plan unchanged');
  assert.equal(D.deployPlan('g1', [], S).some((s) => s.id === 'keys-remember'), false, 'plain plan remembers no key change');
} finally {
  globalThis.fetch = realFetch;
}
console.log('test-listen-plan: ok');
