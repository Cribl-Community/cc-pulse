// R1: Check all sources must use saved keys. A click before loadKeys resolves, or a rejected load
// stored as {}, used to score every source as auto — including one already on kv:devname, which then
// stops on the IP in host and reports a relay.
// Run: node scripts/test-identity-scan-keys.mjs
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-scan-keys-'));
const bundle = (src, out) => {
  execFileSync(join(root, 'node_modules/.bin/esbuild'), [
    join(root, src), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, out)}`,
    '--define:import.meta.env.BASE_URL="/"',
    '--define:import.meta.env.DEV=false',
    '--log-level=error',
  ], { stdio: 'pipe' });
};

bundle('src/lib/scanKeys.ts', 'scanKeys.mjs');
bundle('src/lib/identity.ts', 'identity.mjs');
bundle('src/lib/deploy.ts', 'deploy.mjs');

const K = await import(join(tmp, 'scanKeys.mjs'));
const I = await import(join(tmp, 'identity.mjs'));
const D = await import(join(tmp, 'deploy.mjs'));

const sources = [{ id: 'prod-eu|tcp:in_fw', group: 'prod-eu', input: 'tcp:in_fw' }];
const stamp = 'live|prod-eu';
const keyFor = D.keyFor;

const notReady = K.specsIfReady(sources, { status: 'loading', stamp }, stamp, keyFor);
assert.equal(notReady, undefined, 'a check does not score sources while saved keys are still loading');

let release;
const pending = new Promise((r) => { release = r; });
const flight = K.settleKeyLoad(['prod-eu'], () => pending);
assert.equal(K.specsIfReady(sources, { status: 'loading', stamp }, stamp, keyFor), undefined, 'an in-flight load is not an empty key map');
release({ 'tcp:in_fw': 'kv:devname' });
const settled = await flight;
assert.equal(settled.status, 'ready');
const specs = K.specsIfReady(sources, { ...settled, stamp }, stamp, keyFor);
assert.ok(specs, 'ready load produces specs');
assert.equal(specs[0].spec, 'kv:devname', 'a source already on kv:devname is not scored as auto');

const failed = await K.settleKeyLoad(['prod-eu'], async () => { throw new Error('kv down'); });
assert.deepEqual(failed, { status: 'error' }, 'a rejected load is an error, not {}');
assert.equal(K.specsIfReady(sources, { status: 'error', stamp }, stamp, keyFor), undefined, 'a rejected load does not score every source as auto');

const stale = K.specsIfReady(sources, { status: 'ready', stamp: 'live|', keys: {} }, stamp, keyFor);
assert.equal(stale, undefined, 'a ready map for a different fleet is not used (empty initial {} must not count)');

const missingGroup = K.specsIfReady(sources, { status: 'ready', stamp, keys: {} }, stamp, keyFor);
assert.equal(missingGroup, undefined, 'a ready map that omitted the group is not scored as auto');

const noSaved = K.specsIfReady(sources, { status: 'ready', stamp, keys: { 'prod-eu': {} } }, stamp, keyFor);
assert.equal(noSaved[0].spec, 'auto', 'a loaded group with no saved key is auto');

const relay = JSON.parse(readFileSync(join(root, 'scripts/fixtures/072/relay.json'), 'utf8'));
assert.equal(I.keyVerdict('auto', relay).status, 'relay', 'auto on the relay fixture stops on the IP in host');
assert.notEqual(I.keyVerdict('kv:devname', relay).status, 'relay', 'kv:devname on the same events is not a relay');
assert.equal(I.keyVerdict(specs[0].spec, relay).status, I.keyVerdict('kv:devname', relay).status, 'the check uses the saved spec');

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const realFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => new Response('missing', { status: 404 });
  assert.deepEqual(await D.loadKeys('prod-eu'), {}, 'a missing key is an empty map');

  globalThis.fetch = async () => new Response(JSON.stringify({ items: [{ value: { 'tcp:in_fw': 'kv:devname' } }] }), { status: 200 });
  assert.deepEqual(await D.loadKeys('prod-eu'), { 'tcp:in_fw': 'kv:devname' }, 'a saved kv:devname is returned');

  globalThis.fetch = async () => new Response('nope', { status: 500 });
  await assert.rejects(D.loadKeys('prod-eu'), 'a failed key read rejects instead of looking like no keys');

  globalThis.fetch = async () => { throw new Error('offline'); };
  await assert.rejects(D.loadKeys('prod-eu'), 'a network failure rejects instead of looking like no keys');
} finally {
  globalThis.fetch = realFetch;
}

console.log('identity-scan-keys tests ok');
