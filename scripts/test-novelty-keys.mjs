// F1: novelty.ts keys, part packing, probeInputsFor.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-novelty.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/novelty.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const n = await import(out);

assert.equal(n.sourceKeyOf('syslog:in_syslog:udp'), 'syslog:in_syslog');
assert.equal(n.sourceKeyOf('syslog:pck-a.src-b'), 'syslog:pck-a.src-b');
assert.equal(n.sourceKeyOf('syslog:pck-a.src-b:tcp'), 'syslog:pck-a.src-b');
assert.equal(n.sourceKeyOf('http:in_http'), 'http:in_http');
assert.equal(n.knownSendersKey('prod', 'syslog:pck-a.src-b'), 'known/senders/prod/7379736c6f673a70636b2d612e7372632d62');
assert.equal(n.knownSourcesKey('04-2025'), 'known/sources/04-2025');

const bg = n.sourcesByGroup({ v: 1, seededAtS: 5, items: [
  { group: 'a', input: 'x', knownAtS: 1 }, { group: 'b', input: 'y', knownAtS: 2 }, { group: 'a', input: 'z', knownAtS: 3 }] });
assert.deepEqual(Object.keys(bg).sort(), ['known/sources/a', 'known/sources/b']);
assert.equal(bg['known/sources/a'].items.length, 2);
assert.equal(bg['known/sources/a'].seededAtS, 5);
assert.equal(bg['known/sources/a'].v, 1);

const size = (v) => Buffer.byteLength(JSON.stringify(v), 'utf8');
for (const [count, len] of [[5000, 41], [1200, 250]]) {
  const names = Array.from({ length: count }, (_, i) => String(i).padStart(len, 'n'));
  const rec = { v: 1, names, seededAtS: 7, keySpec: 'auto' };
  const parts = n.packKnownSenders(rec);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(size(p) <= 40000, `part size ${size(p)}`);
  assert.equal(parts[0].parts, parts.length);
  assert.deepEqual(n.unpackKnownSenders(parts), { ...rec, names: [...names].sort() });
  assert.equal(n.unpackKnownSenders(parts.slice(0, -1)), undefined);
  assert.equal(n.unpackKnownSenders([...parts, { names: ['zzz'] }]).names.length, count);
}
assert.equal(n.unpackKnownSenders([]), undefined);
assert.equal(n.unpackKnownSenders([{ names: ['a'], parts: 2, v: 1 }]), undefined);

const pi = n.probeInputsFor;
assert.deepEqual(pi({ untilS: 10, inputs: ['a'] }, ['b'], 20), ['b']);
assert.deepEqual(pi({ untilS: 30, inputs: ['a'] }, ['b'], 20), ['a', 'b']);
assert.deepEqual(pi({ untilS: 30, inputs: [] }, ['b'], 20), []);
assert.deepEqual(pi({ untilS: 30, inputs: ['a'] }, [], 20), []);
assert.deepEqual(pi({ untilS: 30, inputs: ['a'] }, 'all', 20), []);
assert.deepEqual(pi({ untilS: 10, inputs: ['a'] }, 'all', 20), []);

const src = readFileSync(join(root, 'src/lib/novelty.ts'), 'utf8');
assert.ok(!/^\s*import\s/m.test(src), 'no imports');
console.log('novelty-keys: ok');
