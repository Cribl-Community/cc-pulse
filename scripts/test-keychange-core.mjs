// Spec 074 F1: keyChange.ts core. Run: node scripts/test-keychange-core.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-keychange-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/keyChange.ts'), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(tmp, 'kc.mjs')}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error',
], { stdio: 'pipe' });
const K = await import(join(tmp, 'kc.mjs'));

const t = (h, m, d = 4) => Date.UTC(2026, 11, d, h, m) / 1000;
assert.equal(K.SETTLE_S, 180);
assert.equal(K.RUN_S, 60);
assert.equal(K.keyChangePath('g'), 'keychanges/g');

assert.equal(K.nextSnapshotRunS('fast', t(10, 8)), t(10, 15));
assert.equal(K.nextSnapshotRunS('fast', t(10, 15)), t(10, 15));
assert.equal(K.nextSnapshotRunS('standard', t(10, 11)), t(10, 15));
assert.equal(K.nextSnapshotRunS('hourly', t(10, 6)), t(11, 5));
const rc = { hour: 7, minute: 0, tz: 'UTC' };
assert.equal(K.nextSnapshotRunS('daily', t(8, 0), rc), t(7, 0, 5));
assert.equal(K.nextSnapshotRunS('daily', t(6, 0), rc), t(7, 0));

const change = { input: 'http:in_x:cribl', spec: 'host', prev: 'field:lab', atS: t(10, 0) };
const base = { change, load: 'fast', rollCall: undefined, tz: 'utc' };
const eta = t(10, 15) + 60;
let s = K.keyChangeStatus({ ...base, stateAsOf: t(10, 0), nowS: t(10, 5) });
assert.equal(s.phase, 'waiting');
assert.equal(s.etaS, eta);
assert.match(s.text, /^Sender key changed at 10:00(?: AM)?\. Pulse counts senders again at about 10:16(?: AM)?\. Until then, this page shows the count from before the change\.$/);
s = K.keyChangeStatus({ ...base, stateAsOf: t(10, 0), nowS: eta + 901 });
assert.equal(s.phase, 'late');
assert.match(s.text, /^Sender key changed at 10:00(?: AM)?\. The count expected at about 10:16(?: AM)? has not arrived\. Use Count now to count from the heartbeats\.$/);
s = K.keyChangeStatus({ ...base, stateAsOf: t(10, 3), nowS: t(10, 4) });
assert.equal(s.phase, 'counted');
assert.match(s.text, /^Sender key changed at 10:00(?: AM)?\. Counted again at 10:03(?: AM)?\.$/);

// KV with mocked fetch
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
let store = null;
globalThis.fetch = async (url, init) => {
  const m = (init && init.method) || 'GET';
  if (m === 'PUT') { store = JSON.parse(init.body); return new Response('{}', { status: 200 }); }
  if (store === null) return new Response('nf', { status: 404 });
  return new Response(JSON.stringify(store), { status: 200 });
};
assert.deepEqual(await K.loadKeyChanges('g'), {});
const now = t(12, 0);
const a = { input: 'a', spec: 'host', prev: '', atS: now - 100 };
const b = { input: 'b', spec: 'host', prev: '', atS: now - 200 };
const old = { input: 'old', spec: 'host', prev: '', atS: now - 8 * 86400 };
store = { b, old };
let m = await K.saveKeyChange('g', a, now);
assert.deepEqual(Object.keys(m).sort(), ['a', 'b']);
const a2 = { ...a, spec: 'ip', atS: now - 50 };
m = await K.saveKeyChange('g', a2, now);
assert.deepEqual(m.a, a2);
assert.deepEqual(m.b, b);
assert.deepEqual(store, m);
console.log('ok keychange core');
