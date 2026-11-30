// Tests src/lib/drift.ts: hashOf, classify, lineDiff.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(join(tmpdir(), 'pulse-drift-'));
execFileSync(join(root, 'node_modules/.bin/esbuild'), [join(root, 'src/lib/drift.ts'), '--bundle', '--format=esm', `--outfile=${join(tmp, 'drift.mjs')}`], { stdio: 'pipe' });
const { hashOf, classify, lineDiff } = await import(join(tmp, 'drift.mjs'));

const saved = (query, extra = {}) => ({ query, earliest: '-5m', latest: 'now', description: 'd', schedule: { cronSchedule: '*/5 * * * *', enabled: true, tz: 'UTC' }, ...extra });

// hashOf
const base = saved('a | b\nc');
assert.equal(hashOf('saved', base), hashOf('saved', saved('a | b   \nc  \n', { appId: 'x', user: 'u', sampleRate: 1 })));
assert.equal(hashOf('saved', base), hashOf('saved', { ...base, schedule: { tz: 'UTC', enabled: true, cronSchedule: '*/5 * * * *', extra: 1 } }));
assert.notEqual(hashOf('saved', base), hashOf('saved', saved('a | b\nd')));
assert.notEqual(hashOf('saved', base), hashOf('saved', { ...base, schedule: { ...base.schedule, enabled: false } }));
assert.notEqual(hashOf('saved', base), hashOf('saved', { ...base, latest: '-1m' }));
const n = { targets: ['t'], condition: 'search', disabled: false, conf: { message: 'm', savedQueryId: 'q' }, id: 'x' };
assert.equal(hashOf('notification', n), hashOf('notification', { ...n, id: 'y', group: 'g' }));
assert.notEqual(hashOf('notification', n), hashOf('notification', { ...n, targets: ['u'] }));
assert.notEqual(hashOf('notification', n), hashOf('notification', { ...n, conf: { message: 'z' } }));
assert.notEqual(hashOf('lookup', 'a,b\n1,2\n'), hashOf('lookup', 'a,b\n1,3\n'));
assert.match(hashOf('lookup', 'x'), /^[0-9a-f]{16}$/);

// classify
const V1 = saved('v1'), V2 = saved('v2'), EDIT = saved('mine');
const o = (id, body, off) => ({ kind: 'saved', id, body, ...(off ? { off: true } : {}) });
const man = (...a) => ({ objects: a.map(([id, b]) => ({ kind: 'saved', id, hash: hashOf('saved', b) })) });
const st = (d, i, m, id = 's') => classify(d, i, m).find((r) => r.id === id);
assert.equal(st([o('s', V1)], [o('s', V1)], man(['s', V1])).status, 'same');
assert.equal(st([o('s', V2)], [o('s', V1)], man(['s', V1])).status, 'upgrade');
assert.equal(st([o('s', V1)], [o('s', EDIT)], man(['s', V1])).status, 'edited');
assert.equal(st([o('s', V2)], [o('s', EDIT)], man(['s', V1])).status, 'edited+upgrade');
assert.equal(st([o('s', V1)], [], man()).status, 'new');
const off = st([o('s', V1, true)], [o('s', V1)], man(['s', V1]));
assert.equal(off.status, 'off');
assert.equal(st([o('s', V1, true)], [o('s', saved('v1', { schedule: { ...V1.schedule, enabled: false } }))], man(['s', V1])).status, 'same');
assert.equal(st([o('s', V1)], [], man(['s', V1])).status, 'missing');
assert.equal(st([o('s', V2)], [o('s', V1)], null).status, 'unknown');
assert.equal(st([o('s', V1)], [o('s', EDIT)], null).status, 'unknown');
const up = st([o('s', V2)], [o('s', V1)], man(['s', V1]));
assert.deepEqual(up.fields, [{ name: 'query', now: 'v1', after: 'v2' }]);
assert.equal(classify([o('a', V1), o('b', V1)], [o('a', V1), o('b', V1)], null).length, 2);

// lineDiff
assert.deepEqual(lineDiff('a\nb\nc', 'a\nx\nc\nd'), [
  { op: ' ', line: 'a' }, { op: '-', line: 'b' }, { op: '+', line: 'x' }, { op: ' ', line: 'c' }, { op: '+', line: 'd' },
]);
assert.ok(lineDiff('a\nb\nc', 'a\nb\nc').every((l) => l.op === ' '));
assert.deepEqual(lineDiff('', 'a'), [{ op: '+', line: 'a' }]);
console.log('drift ok');
