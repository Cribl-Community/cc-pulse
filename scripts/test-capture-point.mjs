// Spec 080 F3: captureBody capture point and keyVerdict 'measure'.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const bundle = async (f, n) => {
  const out = join(root, `node_modules/.cache-pulse-test-${n}.mjs`);
  await esbuild.build({ entryPoints: [join(root, f)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const C = await bundle('src/lib/capture.ts', 'cp-capture');
const I = await bundle('src/lib/identity.ts', 'cp-identity');

const today = { filter: '__inputId === "syslog:p.s"', level: 1, duration: 10, maxEvents: 100 };
assert.equal(C.captureBody('syslog:p.s', { point: { pack: 'p' } }).filter, '__inputId === "syslog:p.s" && __srcPack === "p"');
assert.equal(C.captureBody('syslog:p.s', { point: { pack: 'p' } }).level, 1);
assert.equal(C.captureBody('syslog:p.s', { point: { pack: 'p', level: 2 } }).level, 2);
assert.ok(C.captureBody('syslog:p.s', { point: { pack: 'p', level: 2 } }).filter.endsWith(" && !String(_metric).startsWith('pulse.')"));
assert.ok(!C.captureBody('syslog:p.s', { point: { pack: 'p', level: 1 } }).filter.includes('_metric'));
{
  /* The filter is a Stream expression: it keeps real events and drops Pulse's own rows. */
  const f = C.captureBody('syslog:p.s', { point: { pack: 'p', level: 2 } }).filter;
  const run = (e) => new Function('__inputId', '__srcPack', '_metric', `return (${f});`)(e.__inputId, e.__srcPack, e._metric);
  assert.equal(run({ __inputId: 'syslog:p.s', __srcPack: 'p' }), true);
  assert.equal(run({ __inputId: 'syslog:p.s', __srcPack: 'p', _metric: 'cpu.load' }), true);
  assert.equal(run({ __inputId: 'syslog:p.s', __srcPack: 'p', _metric: 'pulse.keysample' }), false);
  assert.equal(run({ __inputId: 'syslog:p.s', __srcPack: 'p', _metric: 'pulse.keyprobe' }), false);
  assert.equal(run({ __inputId: 'syslog:p.s', __srcPack: 'q' }), false);
}
assert.deepEqual(C.captureBody('syslog:p.s'), today);
assert.deepEqual(C.captureBody('syslog:p.s', { point: { pack: 'p' }, before: true }), today);
assert.deepEqual(C.captureBody('syslog:p.s', { point: { level: 3 } }), today);
assert.equal(I.keyVerdict('auto', [], { pack: 'p', sending: true }).status, 'measure');
assert.equal(I.keyVerdict('auto', []).status, 'none');
assert.equal(I.keyVerdict('auto', [], { pack: 'p' }).status, 'none');
console.log('ok capture-point');
