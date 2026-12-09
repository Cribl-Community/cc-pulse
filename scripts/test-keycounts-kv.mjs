// Mocked-fetch tests for loadKeyCounts / saveKeyCount (spec 075).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-kck-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/keyChange.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, 'kc.mjs')}`], { stdio: 'pipe' });
globalThis.window = { CRIBL_API_URL: '/api/v1' };
const C = await import(join(tmp, 'kc.mjs'));

const calls = [];
let getStatus = 404; let getBody = '';
globalThis.fetch = async (url, init) => {
  calls.push({ url: String(url), method: init?.method ?? 'GET', body: init?.body });
  if (init?.method === 'PUT') return new Response('', { status: 200 });
  return new Response(getBody, { status: getStatus });
};

assert.deepEqual(await C.loadKeyCounts('g'), {});
assert.ok(calls[0].url.endsWith('/kvstore/keycounts/g'));
getStatus = 500;
await assert.rejects(() => C.loadKeyCounts('g'));

const sc = (n) => ({ atS: n, countedAtS: n + 1, rows: [] });
calls.length = 0; getStatus = 200; getBody = JSON.stringify({ a: sc(1) });
const merged = await C.saveKeyCount('g', 'b', sc(2));
assert.deepEqual(Object.keys(merged).sort(), ['a', 'b']);
const puts = calls.filter((c) => c.method === 'PUT');
assert.equal(puts.length, 1);
assert.ok(puts[0].url.endsWith('/kvstore/keycounts/g'));
assert.deepEqual(JSON.parse(puts[0].body), { a: sc(1), b: sc(2) });

calls.length = 0; getStatus = 500;
await assert.rejects(() => C.saveKeyCount('g', 'b', sc(2)));
assert.equal(calls.filter((c) => c.method === 'PUT').length, 0);
console.log('test-keycounts-kv ok');
