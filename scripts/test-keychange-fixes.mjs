// Spec 074 outside-review fixes. Run: node scripts/test-keychange-fixes.mjs
//  - counts computed by Compute now (no stateAsOf) count as "counted" once they are newer than the settled change
//  - a failed keychanges read throws, so saveKeyChange never overwrites other inputs' entries
//  - Count now waits for the settle window; Retire mutes from the settle time at the earliest; muted names drop out;
//    a just-retired notice stays on the Identity page
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-keychange-fixes-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/keyChange.ts'), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(tmp, 'kc.mjs')}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error',
], { stdio: 'pipe' });
globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const K = await import(join(tmp, 'kc.mjs'));

const t = (h, m) => Date.UTC(2026, 11, 4, h, m) / 1000;
const change = { input: 'http:in_http_hostmiss:cribl', spec: 'host', prev: 'field:lab', atS: t(10, 8) };
const st = (stateAsOf, nowS) => K.keyChangeStatus({ change, stateAsOf, load: 'fast', nowS, tz: 'utc' }).phase;
assert.equal(st(undefined, t(10, 10)), 'waiting', 'unknown counts time → waiting');
assert.equal(st(t(10, 20), t(10, 20)), 'counted', 'a Compute now after the settle window counts');

// Count now feeds the sources table: the senders since the settle, how they were found, their names.
const cv = K.countedView([
  { asset: 'fw-b', key_src: 'csv:7', last_seen: t(10, 20) }, { asset: 'fw-a', key_src: 'csv:7', last_seen: t(10, 20) },
  { asset: 'hostmiss', key_src: 'field:lab', last_seen: change.atS + 12 },
], change);
assert.deepEqual([cv.n, cv.how, cv.names], [2, 'CSV column 8', ['fw-a', 'fw-b']], 'countedView: settled senders only, one rule without a count, names sorted');
const cv2 = K.countedView([{ asset: 'a', key_src: 'ip', last_seen: t(10, 20) }, { asset: 'b', key_src: 'host', last_seen: t(10, 20) }, { asset: 'c', key_src: 'ip', last_seen: t(10, 20) }], change);
assert.equal(cv2.how, 'sender IP (2), host field (1)', 'countedView: several rules, by count');

const realFetch = globalThis.fetch;
const calls = [];
const mock = (status) => { globalThis.fetch = async (u, init) => { calls.push({ u: String(u), method: init?.method ?? 'GET' }); return new Response(status === 200 ? '{}' : 'x', { status }); }; };
try {
  mock(404);
  assert.deepEqual(await K.loadKeyChanges('g'), {}, '404 → no changes');
  mock(500);
  await assert.rejects(K.loadKeyChanges('g'), 'a 500 read throws');
  calls.length = 0;
  await assert.rejects(K.saveKeyChange('g', change), 'saveKeyChange fails when the map cannot be read');
  assert.equal(calls.some((c) => c.method === 'PUT'), false, 'and it writes nothing');
} finally {
  globalThis.fetch = realFetch;
}

const kn = readFileSync(join(root, 'src/components/KeyChangeNotice.tsx'), 'utf8');
assert.match(kn, /disabled=\{busy \|\| !settled\}/, 'Count now is off until the change settles');
assert.match(kn, /Math\.max\(Number\(o\.last_seen\), settledS\)/, 'the mute runs from the settle time at the earliest');
assert.match(kn, /\.filter\(\(o\) => !muted\.has\(o\.asset\) && !retiredNames\.includes\(o\.asset\)\)/, 'names already muted are not offered again');
const idp = readFileSync(join(root, 'src/pages/Identity.tsx'), 'utf8');
assert.match(idp, /countsComputedAt\(stateSource, stateAsOf, updatedAt\)/, 'the notice reads when the counts were computed, not only stateAsOf');
assert.match(idp, /!justRetired\.has\(s\.id\)/, 'a notice retired in this visit stays on screen');
assert.doesNotMatch(idp, /stateAsOf=\{stateAsOf \?\? 0\}/, 'no stateAsOf ?? 0 left');
assert.match(idp, /onCounted=\{noteCounted\(c\.s\.id\)\}/, 'the page notice hands its Count now rows to the table');
assert.match(idp, /Counted now/, 'a row showing Count now rows says so');

console.log('keychange fixes ok');
