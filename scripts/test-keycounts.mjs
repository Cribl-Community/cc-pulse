// Tests for keyChange.ts saved counts, before-change text and gap sources (spec 075).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-kc-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/keyChange.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, 'kc.mjs')}`], { stdio: 'pipe' });
const C = await import(join(tmp, 'kc.mjs'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/timefmt.ts'), '--bundle', '--format=esm', '--platform=node', `--outfile=${join(tmp, 'tf.mjs')}`], { stdio: 'pipe' });
const { formatClock } = await import(join(tmp, 'tf.mjs'));

assert.equal(C.KEY_COUNT_CAP, 1000);
assert.equal(C.keyCountPath('g1'), 'keycounts/g1');
const change = { input: 'i', spec: 's', prev: 'p', atS: 100 };
const row = (n) => ({ asset: 'a' + n, key_src: 'ip', last_seen: n, extra: 1 });
const pc = C.packCount([row(1)], change, 200);
assert.deepEqual(pc, { atS: 100, countedAtS: 200, rows: [{ asset: 'a1', key_src: 'ip', last_seen: 1 }] });
assert.equal(C.packCount(Array.from({ length: 1001 }, (_, i) => row(i)), change, 1), undefined);
assert.equal(C.packCount(Array.from({ length: 1000 }, (_, i) => row(i)), change, 1).rows.length, 1000);
assert.equal(C.savedCountFor(pc, change, false), pc.rows);
assert.equal(C.savedCountFor(pc, { ...change, atS: 101 }, false), undefined);
assert.equal(C.savedCountFor(pc, change, true), undefined);
assert.equal(C.savedCountFor(undefined, change, false), undefined);
assert.equal(C.savedCountFor(pc, undefined, false), undefined);

const eta = 1_700_000_000;
assert.equal(C.beforeChangeText({ phase: 'waiting', etaS: eta, text: '' }, 'utc'), `Before the change. Pulse counts again about ${formatClock(eta, 'utc')}.`);
assert.equal(C.beforeChangeText({ phase: 'late', etaS: eta, text: '' }, 'utc'), 'Before the change. Use Count now.');
assert.equal(C.beforeChangeText({ phase: 'counted', etaS: eta, text: '' }, 'utc'), '');

const ch = { 'g-b': { 'tcp:z': change, 'http:a': change }, 'g-a': { 'x:y': change } };
assert.deepEqual(C.gapSources(new Set(), ch), [{ group: 'g-a', input: 'x:y' }, { group: 'g-b', input: 'http:a' }, { group: 'g-b', input: 'tcp:z' }]);
assert.deepEqual(C.gapSources(new Set(['g-b|tcp:z']), ch).map((s) => s.input), ['x:y', 'http:a']);
console.log('test-keycounts ok');
