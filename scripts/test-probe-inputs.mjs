// F4 (spec 082): probeVars inputs, measurePlan inputs, probe-ending plans reset PULSE_PROBE_INPUTS.
// Run: node scripts/test-probe-inputs.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-pinputs-'));
const build = (src, out) => execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error'], { stdio: 'pipe' });
build('src/lib/deploy.ts', 'deploy.mjs');
build('src/lib/keyProbe.ts', 'probe.mjs');
const D = await import(join(tmp, 'deploy.mjs'));
const P = await import(join(tmp, 'probe.mjs'));

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const run = async (steps, state) => {
  const patches = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url), m = (init.method ?? 'GET').toUpperCase();
    const res = (s, b) => new Response(typeof b === 'string' ? b : JSON.stringify(b), { status: s });
    const kv = u.match(/\/kvstore\/(.+)$/);
    if (kv && m === 'GET') return kv[1] in state.kv ? res(200, JSON.stringify(state.kv[kv[1]])) : res(404, 'nf');
    if (kv) return res(200, '{}');
    const pv = u.match(/\/lib\/vars\/([A-Z_]+)$/);
    if (pv && m === 'GET') return pv[1] in state.vars ? res(200, { items: [{ id: pv[1], value: state.vars[pv[1]] }] }) : res(404, {});
    if (pv && m === 'PATCH') { patches.push(JSON.parse(String(init.body))); return res(200, {}); }
    return res(200, { items: [] });
  };
  for (const s of steps.filter((x) => /^probe-vars/.test(x.id) || x.id === 'keys-final')) await s.run();
  const last = (id) => patches.filter((p) => p.id === id).at(-1);
  return { patches, last };
};
const keys = { g: { 'syslog:a': 'json:hostname', 'syslog:b': 'ip' } };
let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log(`  ✔ ${name}`); };

await t('probeVars inputs', () => {
  assert.deepEqual(P.probeVars(1000, 5, ['host']).PULSE_PROBE_INPUTS, []);
  const v = P.probeVars(1000, 5, ['json:hostname'], ['syslog:a']);
  assert.deepEqual(v.PULSE_PROBE_INPUTS, ['syslog:a']);
  assert.deepEqual(v.PULSE_PROBE_RULES, P.probeRules(['json:hostname']));
});
await t('measurePlan with inputs', async () => {
  const r = await run(D.measurePlan(['g'], { nowS: 1000, keys, inputs: ['syslog:a'] }), { kv: {}, vars: {} });
  assert.equal(r.last('PULSE_PROBE_INPUTS').type, 'array');
  assert.deepEqual(JSON.parse(r.last('PULSE_PROBE_INPUTS').value), ['syslog:a']);
  assert.equal(r.last('PULSE_PROBE_UNTIL').value, '1300');
  assert.deepEqual(JSON.parse(r.last('PULSE_PROBE_RULES').value), P.probeRules(['json:hostname']));
});
await t('open window unions inputs and keeps the later end', async () => {
  const r = await run(D.measurePlan(['g'], { nowS: 1000, keys, inputs: ['syslog:a'] }),
    { kv: {}, vars: { PULSE_PROBE_UNTIL: '1500', PULSE_PROBE_INPUTS: '["syslog:b"]' } });
  assert.deepEqual(JSON.parse(r.last('PULSE_PROBE_INPUTS').value).sort(), ['syslog:a', 'syslog:b']);
  assert.equal(r.last('PULSE_PROBE_UNTIL').value, '1500');
  const rules = JSON.parse(r.last('PULSE_PROBE_RULES').value);
  assert.ok(rules.includes('json:hostname') && rules.includes('ip'));
});
await t('window from setup/listen record', async () => {
  const r = await run(D.measurePlan(['g'], { nowS: 1000, keys, inputs: ['syslog:a'] }),
    { kv: { 'setup/listen': { startS: 900, endS: 1500, inputs: ['syslog:b'] } }, vars: {} });
  assert.deepEqual(JSON.parse(r.last('PULSE_PROBE_INPUTS').value).sort(), ['syslog:a', 'syslog:b']);
});
await t('without inputs writes []', async () => {
  const r = await run(D.measurePlan(['g'], { nowS: 1000, keys }), { kv: {}, vars: { PULSE_PROBE_INPUTS: '["syslog:b"]', PULSE_PROBE_UNTIL: '900' } });
  assert.deepEqual(JSON.parse(r.last('PULSE_PROBE_INPUTS').value), []);
});
await t('keys-final resets inputs', async () => {
  const s = { dataset: 'd', destination: 'x', routeFilter: '' };
  const r = await run(D.deployPlan('g', ['syslog:a'], s, { keys: { 'syslog:a': 'host' } }), { kv: { 'keys/g': {} }, vars: {} });
  assert.equal(r.last('PULSE_PROBE_UNTIL').value, '0');
  assert.deepEqual(JSON.parse(r.last('PULSE_PROBE_INPUTS').value), []);
});
console.log(`${n} passed`);
