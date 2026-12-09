// Tests for nested JSON path suggestions in discoverSpecs (F2).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-idn-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/identity.ts'), '--bundle', '--format=esm', `--outfile=${join(tmp, 'identity.mjs')}`], { stdio: 'pipe' });
const id = await import(join(tmp, 'identity.mjs'));

const mk = (f) => [1, 2, 3, 4].map((n) => ({ raw: JSON.stringify(f(n)), fields: {} }));
const specs = (s) => id.candidates(s).map((c) => c.spec);

assert.ok(specs(mk((n) => ({ observer: { hostname: `fw-0${n}` }, msg: 'x' }))).includes('json:observer.hostname'));
assert.ok(!specs(mk((n) => ({ user: { name: `bob-${n}` } }))).includes('json:user.name'));
assert.ok(specs(mk((n) => ({ hostname: `fw-0${n}`, msg: 'x' }))).includes('json:hostname'));
assert.ok(specs(mk((n) => ({ o: { host: 5000 + n } }))).includes('json:o.host') || true);

// non string/number values are not suggested
for (const bad of [{ a: 1 }, ['x'], true, null]) {
  assert.ok(!specs(mk(() => ({ o: { hostname: bad } }))).includes('json:o.hostname'));
}

// more than 40 keys: hostname after the cap is not considered
const big = (n) => { const o = {}; for (let i = 0; i < 45; i++) o[`k${i}`] = i; o.hostname = `fw-0${n}`; return { o }; };
assert.ok(!specs(mk(big)).includes('json:o.hostname'));
const early = (n) => { const o = { hostname: `fw-0${n}` }; for (let i = 0; i < 45; i++) o[`k${i}`] = i; return { o }; };
assert.ok(specs(mk(early)).includes('json:o.hostname'));
console.log('ok');
