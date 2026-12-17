// R4: after the first install, every source the final Deploy marked known is inside the key-change grace (D7), not
// only the ones whose key changed. Right after a deploy the state rows hold only the senders heard in the first
// minutes; a chosen source left on `auto` must not show every slower sender as new, or as a burst above 25.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const build = async (src, tag) => {
  const out = join(root, `node_modules/.cache-pulse-test-novelty-deploy-grace-${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const N = await build('src/lib/novelty.ts', 'n');
const L = await build('src/lib/noveltyLoad.ts', 'l');
const K = await build('src/lib/noveltyKnown.ts', 'k');
const S = await build('src/lib/knownStore.ts', 's');
const R = await build('src/lib/noveltyRefresh.ts', 'r');

const G = 'prod';
const T = 1_800_000_000; // the final Deploy
const ent = (input, asset, t) => ({ group: G, input, asset, last_seen: t - 5, key_src: 'host' });
const kA = N.knownSendersKey(G, 'syslog:a'); // chosen, key left on `auto`: no key change recorded
const kB = N.knownSendersKey(G, 'syslog:b'); // chosen, no heartbeats at the first load
const clone = (x) => JSON.parse(JSON.stringify(x));

// An in-memory KV behind the real store (re-read merge), and readNovelty on top of it.
const kv = new Map();
const kvDeps = {
  get: async (k) => (kv.has(k) ? clone(kv.get(k)) : null),
  put: async (k, v) => { kv.set(k, clone(v)); },
  keys: async (p) => [...kv.keys()].filter((k) => k.startsWith(p)),
};
let keyChanges = {}; // keys-remember wrote nothing: neither key changed
const deps = {
  configured: async () => [{ group: G, input: 'syslog:a', watched: true }, { group: G, input: 'syslog:b', watched: true }],
  keyChanges: async () => clone(keyChanges),
  load: (n, o) => S.loadKnown(n, kvDeps, o),
  save: (s) => S.saveKnown(s, kvDeps),
};
const rec = (k) => N.unpackKnownSenders([kv.get(`${k}/0`)]);
const read = async (ents, t) => {
  const st = await R.readNovelty([G], ents, t, deps);
  return { st, items: N.findNew(ents, st.configured, st.known.sources, st.known.senders, st.changed, t) };
};

// The final Deploy (markDeployedKnown's write): both chosen sources known, with deployedAtS.
await S.saveKnownSources(K.deployKnownSources(G, ['syslog:a:udp', 'syslog:b'], T), kvDeps);
assert.ok(kv.get(N.knownSourcesKey(G)).items.every((i) => i.deployedAtS === T), 'the deploy marks its sources (deployedAtS)');

// Load 1, a minute after the deploy: only h01 has sent yet; b has no heartbeats.
let ents = [ent('syslog:a', 'h01', T + 60)];
let r = await read(ents, T + 60);
assert.deepEqual(r.items, [], 'load 1: nothing new');
assert.deepEqual(rec(kA).names, ['h01'], 'a is seeded from the first rows');
assert.equal(kv.has(`${kB}/0`), false, 'b has no heartbeats yet: no (empty) record is written');
assert.equal(r.st.changed[kA], T, 'the deploy grace is in the map findNew gets');

// Load 2, an hour later: 40 senders on a (slower ones), b's first sender.
const slow = Array.from({ length: 40 }, (_, i) => `h${String(i + 1).padStart(2, '0')}`);
ents = [...slow.map((h) => ent('syslog:a', h, T + 3600)), ent('syslog:b', 'x1', T + 3600)];
// The regression: with only the recorded key changes (none), the record seeded at load 1 floods a burst of 39.
const known1 = { sources: r.st.known.sources, senders: { [kA]: rec(kA) } };
const old = N.findNew(ents, r.st.configured, known1.sources, known1.senders, {}, T + 3600);
assert.deepEqual(old.map((i) => [i.kind, i.count]), [['burst', 39]], 'without the deploy grace: a day-one burst');
r = await read(ents, T + 3600);
assert.deepEqual(r.items, [], 'load 2: the slower senders are absorbed, no burst, no sender rows');
assert.deepEqual(rec(kA).names, slow, 'a absorbed every sender seen inside the grace');
assert.deepEqual(rec(kB).names, ['x1'], 'b is seeded at its first rows');

// planLoad alone, pure: the same through withDeployGrace (keyChangedAtS stays as given).
{
  const src = K.deployKnownSources(G, ['syslog:a'], T);
  const kc = {};
  const w = L.planLoad(ents, [], { sources: src, senders: { [kA]: { v: 1, names: ['h01'], seededAtS: T + 60, keySpec: '' } } }, kc, T + 3600);
  assert.deepEqual(w.senders[kA].rec.names, slow);
  assert.deepEqual(kc, {}, 'planLoad does not change its arguments');
  assert.deepEqual(L.withDeployGrace(src, { [kA]: T + 500 }), { [kA]: T + 500 }, 'a later key change wins');
  assert.deepEqual(L.withDeployGrace(src, { [kA]: T - 500 }), { [kA]: T });
  assert.equal(L.planLoad([], [], { sources: src, senders: {} }, {}, T + 60), undefined, 'no heartbeats: nothing written');
}

// Past the grace: the set is frozen and a new sender counts as new.
const after = T + N.KEY_CHANGE_GRACE_S + 10;
ents = [...slow.map((h) => ent('syslog:a', h, after)), ent('syslog:a', 'h-new', after), ent('syslog:b', 'x1', after)];
r = await read(ents, after);
assert.deepEqual(r.items.map((i) => [i.kind, i.input, i.asset]), [['sender', 'syslog:a', 'h-new']], 'after 24 h: new senders count');
assert.equal(rec(kA).names.includes('h-new'), false, 'nothing absorbed after the grace');

// A later Deploy does not reopen the grace of a source known before it.
await S.saveKnownSources(K.deployKnownSources(G, ['syslog:a', 'syslog:c'], after), kvDeps);
const items = kv.get(N.knownSourcesKey(G)).items;
assert.equal(items.find((i) => i.input === 'syslog:a').deployedAtS, T, 'a keeps the first deploy');
assert.equal(items.find((i) => i.input === 'syslog:c').deployedAtS, after, 'c, new in this deploy, gets it');
r = await read(ents, after + 60);
assert.deepEqual(r.items.map((i) => i.asset), ['h-new'], 'a is still past its grace');

// Upgrade (no known/sources yet): the seed sets no deployedAtS, so no grace; a later sender is new at once.
{
  const ents0 = [ent('syslog:u', 'u1', T)];
  const w = L.planLoad(ents0, [], { sources: undefined, senders: {} }, {}, T);
  assert.ok(w.sources.items.every((i) => i.deployedAtS === undefined));
  assert.deepEqual(L.withDeployGrace(w.sources, {}), {});
  const snd = Object.fromEntries(Object.entries(w.senders).map(([k, v]) => [k, v.rec]));
  const later = [...ents0, ent('syslog:u', 'u2', T + 600)];
  assert.deepEqual(N.findNew(later, [], w.sources, snd, L.withDeployGrace(w.sources, {}), T + 600).map((i) => i.asset), ['u2']);
}
console.log('test-novelty-deploy-grace: ok');
