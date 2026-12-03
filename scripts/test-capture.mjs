// Unit tests for src/lib/capture.ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-cap-'));
const out = join(tmp, 'capture.mjs');
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/capture.ts'), '--bundle', '--format=esm', `--outfile=${out}`,
], { stdio: 'pipe' });
const C = await import(out);

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1' };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// captureBody defaults and filter
const b = C.captureBody('syslog:in"x');
assert.equal(b.level, 1);
assert.equal(b.duration, 10);
assert.equal(b.maxEvents, 100);
assert.equal(b.filter, '__inputId === "syslog:in\\"x"');
const match = (id) => new Function('__inputId', `return (${b.filter});`)(id);
assert.equal(match('syslog:in"x'), true);
assert.equal(match('syslog:in'), false);
assert.equal(match('syslog:in"x2'), false);

const b2 = C.captureBody('x', { durationS: 25, maxEvents: 5 });
assert.equal(b2.duration, 25);
assert.equal(b2.maxEvents, 5);
assert.equal(b2.level, 1);

// captureErrorKind
assert.equal(C.captureErrorKind(403, 'This node is configured to prevent remote data capture'), 'node-refused');
assert.equal(C.captureErrorKind(403, 'Forbidden'), 'forbidden');
assert.equal(C.captureErrorKind(500, 'x'), 'error');

// captureEvents streamed response
const enc = new TextEncoder();
let seen = null;
let pulls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  seen = { url: String(url), method: init?.method, body: init?.body ? JSON.parse(String(init.body)) : null };
  const parts = ['{"a":1,"__inputId":"x"}\n{"a"', ':2}\n\n', 'not json\n', '{"a":3}\n'];
  const stream = new ReadableStream({
    pull(ctl) {
      pulls++;
      ctl.enqueue(enc.encode(parts.length ? parts.shift() : `{"a":${100 + pulls}}\n`));
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
};
const counts = [];
const evs = await C.captureEvents('g 1', 'x', { maxEvents: 4 }, (n) => counts.push(n));
assert.equal(evs.length, 4);
assert.deepEqual(evs.slice(0, 3).map((e) => e.a), [1, 2, 3]);
assert.equal(typeof evs[3].a, 'number');
assert.deepEqual(counts, [1, 2, 3, 4]);
assert.equal(seen.url, 'http://org/api/v1/m/g%201/system/capture');
assert.equal(seen.method, 'POST');
assert.ok(same(seen.body, C.captureBody('x', { maxEvents: 4 })));

// 403 node-refused
globalThis.fetch = async () => new Response('This node is configured to prevent remote data capture', { status: 403 });
let err;
try {
  await C.captureEvents('g', 'x');
} catch (e) {
  err = e;
}
assert.ok(err instanceof C.CaptureError);
assert.equal(err.kind, 'node-refused');
assert.equal(err.status, 403);

globalThis.fetch = realFetch;
assert.ok(!/kvPut/.test((await import('node:fs')).readFileSync(join(root, 'src/lib/capture.ts'), 'utf8')));
console.log('capture tests ok');