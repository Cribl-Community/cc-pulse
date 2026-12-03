// Spec 072 F4: scanSources, scanEstimate (src/lib/identityScan.ts).
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-iscan-'));
const out = join(tmp, 'identityScan.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/identityScan.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const S = await import(out);

const src = readFileSync(join(root, 'src/lib/identityScan.ts'), 'utf8');
assert.ok(src.includes('captureEvents'), 'uses captureEvents');
assert.ok(!/kvPut|kvSet|kvstore/.test(src), 'no KV writes');

assert.equal(S.scanEstimate(23), 'Captures 10 s from each of 23 sources, about 2 min');
assert.equal(S.scanEstimate(1), 'Captures 10 s from each of 1 source, about 10 s');
assert.equal(S.scanEstimate(3), 'Captures 10 s from each of 3 sources, about 20 s');
assert.equal(S.scanEstimate(11), 'Captures 10 s from each of 11 sources, about 1 min');

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1' };
const enc = new TextEncoder();
const realFetch = globalThis.fetch;

const mkOk = (n = 1) => async () =>
  new Response(new ReadableStream({
    start(c) {
      for (let i = 0; i < n; i++) c.enqueue(enc.encode(`{"_raw":"e${i}","host":"fw-${i}"}\n`));
      c.close();
    },
  }), { status: 200 });

const sources = (n) =>
  Array.from({ length: n }, (_, i) => ({
    id: `s${i}`,
    group: 'g',
    input: `in${i}`,
    spec: 'auto',
  }));

// success, zero events → none
globalThis.fetch = mkOk(0);
let map = await S.scanSources([sources(1)[0]], { concurrency: 2, durationS: 10 });
assert.equal(map.size, 1);
assert.equal(map.get('s0').verdict.status, 'none');
assert.deepEqual(map.get('s0').samples, []);

// CaptureError
globalThis.fetch = async () => new Response('deny', { status: 403 });
map = await S.scanSources([sources(1)[0]], { concurrency: 2, durationS: 10 });
assert.ok('error' in map.get('s0'));
assert.ok(!('verdict' in map.get('s0')));

// durationS and maxEvents 100 on POST body
let seen = null;
globalThis.fetch = async (_url, init) => {
  seen = JSON.parse(String(init.body));
  return mkOk(2)();
};
await S.scanSources([sources(1)[0]], { concurrency: 2, durationS: 7 });
assert.equal(seen.duration, 7);
assert.equal(seen.maxEvents, 100);
assert.equal(seen.level, 1);

// concurrency and start order
let peak = 0;
let cur = 0;
const order = [];
const delays = new Map();
globalThis.fetch = async (url, init) => {
  const input = JSON.parse(String(init.body)).filter.match(/"([^"]+)"/)[1];
  const id = sources(5).find((s) => s.input === input)?.id ?? input;
  order.push(`fetch-${id}`);
  cur++;
  peak = Math.max(peak, cur);
  await new Promise((r) => {
    delays.set(id, r);
  });
  cur--;
  return new Response('', { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
};
const prog = [];
const srcs5 = sources(5);
const pScan = S.scanSources(srcs5, { concurrency: 2, durationS: 10 }, (x) => prog.push({ ...x }));
await new Promise((r) => setTimeout(r, 5));
assert.equal(peak, 2, 'at most 2 concurrent');
assert.deepEqual(order.slice(0, 2), ['fetch-s0', 'fetch-s1'], 'starts in array order');
delays.get('s0')();
delays.get('s1')();
await new Promise((r) => setTimeout(r, 5));
assert.ok(order.includes('fetch-s2'));
delays.get('s2')();
delays.get('s3')();
await new Promise((r) => setTimeout(r, 5));
delays.get('s4')();
await pScan;
assert.equal(prog.filter((x) => x.phase === 'start').length, 5);
assert.equal(prog.filter((x) => x.phase === 'done').length, 5);
assert.ok(prog.some((x) => x.phase === 'start' && x.done === 0));
assert.ok(prog.some((x) => x.phase === 'done' && x.done === 5));

// abort: no new starts after abort; in-flight omitted; completed kept
globalThis.fetch = async (_url, init) => {
  const input = JSON.parse(String(init.body)).filter.match(/"([^"]+)"/)[1];
  if (input === 'in0') {
    return new Response(enc.encode('{"_raw":"x","host":"fw-a"}\n'), { status: 200 });
  }
  await new Promise((resolve, reject) => {
    const sig = init?.signal;
    if (sig?.aborted) reject(sig.reason ?? new DOMException('Aborted', 'AbortError'));
    else sig?.addEventListener('abort', () => reject(sig.reason ?? new DOMException('Aborted', 'AbortError')), { once: true });
    const t = setTimeout(resolve, 60_000);
    if (typeof t.unref === 'function') t.unref();
  });
  return new Response('', { status: 200 });
};
const ac = new AbortController();
const srcs3 = sources(3);
const pAbort = S.scanSources(srcs3, { concurrency: 1, durationS: 10, signal: ac.signal });
await new Promise((r) => setTimeout(r, 30));
ac.abort();
map = await pAbort;
assert.ok(map.has('s0'));
assert.ok(!('error' in map.get('s0')));
assert.ok(!map.has('s1'), 'aborted in-flight omitted');
assert.ok(!map.has('s2'), 'not started after abort');

// A dropped connection is a TypeError, not a CaptureError. It must be stored on that
// source (so the Check cell is "Capture failed", not an em dash) and must not reject
// the detached worker.
let unhandled = 0;
const onUnhandled = () => { unhandled++; };
process.on('unhandledRejection', onUnhandled);
globalThis.fetch = async (_url, init) => {
  const input = JSON.parse(String(init.body)).filter.match(/"([^"]+)"/)[1];
  if (input === 'in0') throw new TypeError('Failed to fetch');
  return mkOk(1)();
};
const failProg = [];
map = await S.scanSources(sources(2), { concurrency: 2, durationS: 10 }, (x) => failProg.push({ ...x }));
await new Promise((r) => setTimeout(r, 30));
process.off('unhandledRejection', onUnhandled);
assert.equal(unhandled, 0, 'a non-CaptureError leaves no unhandled rejection');
assert.equal(map.size, 2);
const failed = map.get('s0');
assert.ok(failed && 'error' in failed && !('verdict' in failed), 'TypeError is stored as { error }');
assert.ok(failed.error instanceof TypeError);
assert.equal(failed.error.message, 'Failed to fetch');
assert.ok(map.get('s1') && 'verdict' in map.get('s1'), 'a sibling capture still stores a verdict');
const doneFail = failProg.find((x) => x.phase === 'done' && x.id === 's0');
assert.ok(doneFail?.result && 'error' in doneFail.result, 'done progress carries the failure');

globalThis.fetch = realFetch;
console.log('identity-scan tests ok');