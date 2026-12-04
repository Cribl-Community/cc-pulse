// setOverrides: one KV read, one kvPut, one publishOverrides (mocked fetch).
// Run: node scripts/test-set-overrides.mjs
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-setov-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [
  join(root, 'src/lib/deploy.ts'), '--bundle', '--format=esm', '--platform=node',
  `--outfile=${join(tmp, 'deploy.mjs')}`,
  '--define:import.meta.env.BASE_URL="/"', '--define:import.meta.env.DEV=false', '--log-level=error',
], { stdio: 'pipe' });
const D = await import(join(tmp, 'deploy.mjs'));

globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/' };
const realFetch = globalThis.fetch;
const mk = (input, asset, max_gap_s = 0) => ({ input, asset, action: 'mute', max_gap_s });
const stored = [mk('a:in', 'x', 1), mk('a:in', 'keep', 2)];
const calls = [];
globalThis.fetch = async (url, init) => {
  const method = (init && init.method) || 'GET';
  const u = String(url);
  calls.push({ method, u, body: init && init.body != null ? String(init.body) : '' });
  if (u.includes('/kvstore/overrides') && method === 'GET') return new Response(JSON.stringify({ items: [{ value: stored }] }), { status: 200 });
  if (u.includes('/system/lookups') && method === 'PUT') return new Response(JSON.stringify({ filename: 'f.csv' }), { status: 200 });
  if (u.endsWith('/system/lookups') && method === 'GET') return new Response(JSON.stringify({ items: [] }), { status: 200 });
  return new Response('{}', { status: 200 });
};
try {
  const out = await D.setOverrides([mk('a:in', 'x', 9), mk('b:in', 'y'), mk('b:in', 'z')]);
  const kv = (m) => calls.filter((c) => c.u.includes('/kvstore/overrides') && c.method === m);
  assert.equal(kv('GET').length, 1);
  assert.equal(kv('PUT').length, 1);
  assert.equal(calls.filter((c) => c.u.includes('/system/lookups') && c.method === 'PUT').length, 1, 'one publish');
  assert.equal(out.length, 4);
  assert.equal(out.find((o) => o.asset === 'x').max_gap_s, 9, 'same input+asset replaced');
  assert.ok(out.some((o) => o.asset === 'keep'), 'others kept');
  assert.deepEqual(JSON.parse(kv('PUT')[0].body), out);
} finally {
  globalThis.fetch = realFetch;
}
console.log('set-overrides tests ok');
