// R2 (spec 082 D10, T0-2): Undo takes out only what its acknowledge added, from each key re-read right before its
// PUT. It never writes back the tab's in-memory `prev`: other users' acknowledgements, the final Deploy's sources and
// a key apply's replaced names, all written after the tab loaded, survive an Undo.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const build = async (src, name) => {
  const out = join(root, `node_modules/.cache-pulse-test-novelty-undo-${name}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const S = await build('src/lib/knownStore.ts', 'store');
const L = await build('src/lib/noveltyLoad.ts', 'load');
const N = await build('src/lib/novelty.ts', 'novelty');
const K = await build('src/lib/noveltyKnown.ts', 'known');

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
function stub(init) {
  const kv = new Map(Object.entries(clone(init)));
  const puts = [];
  const deps = {
    get: async (k) => (kv.has(k) ? clone(kv.get(k)) : null),
    put: async (k, v) => { puts.push(k); kv.set(k, clone(v)); },
    keys: async (p) => [...kv.keys()].filter((k) => k.startsWith(p)),
  };
  return { kv, puts, deps };
}
const rec = (s, k) => N.unpackKnownSenders([s.kv.get(`${k}/0`), ...Array.from({ length: (s.kv.get(`${k}/0`)?.parts ?? 1) - 1 }, (_, i) => s.kv.get(`${k}/${i + 1}`))]);
const putRaw = (s, k, r) => { for (const [i, p] of N.packKnownSenders(r).entries()) s.kv.set(`${k}/${i}`, clone(p)); };

const t0 = 1_800_000_000;
const G = 'prod';
const kSrc = N.knownSourcesKey(G);
const kA = N.knownSendersKey(G, 'syslog:a');
const kB = N.knownSendersKey(G, 'syslog:b');
const init = {
  [kSrc]: { v: 1, seededAtS: t0 - 1000, items: [{ group: G, input: 'syslog:a', knownAtS: t0 - 1000 }, { group: G, input: 'syslog:b', knownAtS: t0 - 1000 }] },
};
const s = stub(init);
putRaw(s, kA, { v: 1, names: ['h1', 'h2'], seededAtS: t0 - 1000, keySpec: 'host' });
putRaw(s, kB, { v: 1, names: ['x1'], seededAtS: t0 - 1000, keySpec: 'host' });

const ent = (input, asset) => ({ group: G, input, asset, last_seen: t0 - 5, key_src: 'host' });
const ents = [ent('syslog:a', 'h1'), ent('syslog:a', 'h2'), ent('syslog:a', 'h3'), ent('syslog:b', 'x1'), ent('syslog:b', 'x2'), ent('syslog:c', 'c1')];

// The tab loads, then alice acknowledges everything new: sender h3 on a, sender x2 on b, source c.
const known = await S.loadKnown([{ group: G, input: 'syslog:a' }, { group: G, input: 'syslog:b' }], s.deps);
const items = N.findNew(ents, [], known.sources, known.senders, {}, t0);
assert.deepEqual(items.map((i) => `${i.kind}:${i.input}`).sort(), ['sender:syslog:a', 'sender:syslog:b', 'source:syslog:c']);
const plan = L.planAck(items, known, ents, 'alice', t0);
await S.saveKnown({ sources: plan.write.sources, senders: plan.write.senders }, s.deps);
assert.ok(rec(s, kA).names.includes('h3') && s.kv.get(kSrc).items.some((i) => i.input === 'syslog:c'));

// Within the 10 s, other writers: bob acknowledges source d and sender h4 on a; the final Deploy marks e known;
// a key is applied on b, which replaces its record (markKeyApplied's direct PUTs).
await S.saveKnownSources({ v: 1, seededAtS: t0, items: [{ group: G, input: 'syslog:d', knownAtS: t0 + 2, ackedAtS: t0 + 2, ackedBy: 'bob' }] }, s.deps);
await S.saveKnownSenders(G, 'syslog:a', { v: 1, names: ['h4'], seededAtS: t0 - 1000, keySpec: 'host' }, s.deps);
await S.saveKnownSources(K.deployKnownSources(G, ['syslog:e:udp'], t0 + 3), s.deps);
const applied = K.keyApplyPlan(G, 'syslog:b', 'host+port', s.kv.get(kSrc), [ent('syslog:b', 'x1:514'), ent('syslog:b', 'x2:514')], 'carol', t0 + 4);
for (const p of K.replacePuts(applied)) s.kv.set(p.key, clone(p.value));
const bAfterApply = clone(rec(s, kB));

// What the old Undo wrote (the tab's `prev`) would have lost all of that:
const stale = new Map(s.kv);
for (const p of [{ key: kSrc, value: { v: 1, seededAtS: known.sources.seededAtS, items: known.sources.items } },
  ...N.packKnownSenders(known.senders[kA]).map((v, i) => ({ key: `${kA}/${i}`, value: v })),
  ...N.packKnownSenders(known.senders[kB]).map((v, i) => ({ key: `${kB}/${i}`, value: v }))]) stale.set(p.key, p.value);
assert.ok(!stale.get(kSrc).items.some((i) => i.input === 'syslog:d'), 'the regression this test guards: a raw write of prev drops d');

// Undo (alice, t0 + 6).
s.puts.length = 0;
const removal = L.undoRemoval(plan, t0, t0 + 6);
assert.ok(removal);
await S.saveUndo(removal, s.deps);
const srcs = s.kv.get(kSrc).items.map((i) => i.input).sort();
assert.deepEqual(srcs, ['syslog:a', 'syslog:b', 'syslog:d', 'syslog:e'], 'only source c (this acknowledge) is removed; d (bob) and e (Deploy) stay');
assert.equal(s.kv.get(kSrc).items.find((i) => i.input === 'syslog:d').ackedBy, 'bob');
assert.deepEqual(rec(s, kA).names, ['h1', 'h2', 'h4'], 'h3 (this acknowledge) is removed, h4 (bob) stays');
assert.deepEqual(rec(s, kB), bAfterApply, 'the record a key apply replaced is left as it is: no pre-key-change names come back');
assert.ok(!s.puts.some((k) => k.startsWith(kB)), 'nothing is written to the replaced record');
assert.ok(s.puts.every((k) => k.startsWith('known/')));
assert.equal(s.puts.filter((k) => k.startsWith(kA)).at(-1), `${kA}/0`, 'part 0 last');

// Undo a second time (the plan is gone in the hook; even if run again) changes nothing.
s.puts.length = 0;
await S.saveUndo(removal, s.deps);
assert.deepEqual(s.puts, [], 'a second Undo finds nothing of this acknowledge left and writes nothing');

// Past 10 s there is no removal.
assert.equal(L.undoRemoval(plan, t0, t0 + 11), undefined);
assert.deepEqual(L.planUndo(plan, t0, t0 + 11), []);

// planUndo against the re-read state: the same result as saveUndo, nothing of the other writers taken out.
const s2 = stub({});
putRaw(s2, kA, { v: 1, names: ['h1', 'h2', 'h3', 'h4'], seededAtS: t0 - 1000, keySpec: 'host' });
s2.kv.set(kSrc, { v: 1, seededAtS: t0 - 1000, items: [...init[kSrc].items, { group: G, input: 'syslog:c', knownAtS: t0, ackedAtS: t0, ackedBy: 'alice' }, { group: G, input: 'syslog:d', knownAtS: t0 + 2 }] });
const re = await S.loadKnown([{ group: G, input: 'syslog:a' }], s2.deps);
const puts = L.planUndo(plan, t0, t0 + 6, re);
const srcPut = puts.find((p) => p.key === kSrc);
assert.deepEqual(srcPut.value.items.map((i) => i.input).sort(), ['syslog:a', 'syslog:b', 'syslog:d']);
assert.deepEqual(puts.find((p) => p.key === `${kA}/0`).value.names, ['h1', 'h2', 'h4']);

// A source that a Deploy knew before the acknowledge keeps its entry; only the acknowledgement is stripped.
const strip = L.removeSources({ v: 1, seededAtS: t0, items: [{ group: G, input: 'syslog:c', knownAtS: t0 - 50, ackedAtS: t0, ackedBy: 'alice' }] }, removal);
assert.deepEqual(strip.items, [{ group: G, input: 'syslog:c', knownAtS: t0 - 50 }]);
// Another user's acknowledgement of the same source is not this one's to remove.
const other = L.removeSources({ v: 1, seededAtS: t0, items: [{ group: G, input: 'syslog:c', knownAtS: t0 - 1, ackedAtS: t0 - 1, ackedBy: 'bob' }] }, removal);
assert.equal(other.items.length, 1);

// In memory: the removal applied to what is shown now, not a restore of prev.
const shown = { sources: s2.kv.get(kSrc), senders: { [kA]: rec(s2, kA) } };
const after = L.applyUndo(shown, removal);
assert.deepEqual(after.sources.items.map((i) => i.input).sort(), ['syslog:a', 'syslog:b', 'syslog:d']);
assert.deepEqual(after.senders[kA].names, ['h1', 'h2', 'h4']);

// The hook writes Undo through saveUndo (re-read per key), with no raw kvPut, and re-reads the store after.
const hook = readFileSync(join(root, 'src/hooks/useNovelty.ts'), 'utf8');
assert.ok(!/kvPut/.test(hook), 'useNovelty has no raw kvPut');
assert.ok(/saveUndo\(removal\)/.test(hook) && /applyUndo\(/.test(hook) && !/plan\.prev/.test(hook), 'Undo goes through saveUndo and applyUndo, never prev');
console.log('novelty undo: ok');
