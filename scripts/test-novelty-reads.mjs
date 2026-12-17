// R3: a refresh reads each known/senders record once per source, found or not, and known/sources once.
// Before the fix `needed` had one entry per entity row and loadKnown skipped a repeat only when a record was found,
// so on upgrade (no record yet) a fleet of 10,000 senders made ~20,000 sequential KV GETs (loadKnown ran twice).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const build = async (src, tag) => {
  const out = join(root, `node_modules/.cache-pulse-test-novelty-reads-${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const S = await build('src/lib/knownStore.ts', 's');
const R = await build('src/lib/noveltyRefresh.ts', 'r');
const N = await build('src/lib/novelty.ts', 'n');

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
/** In-memory KV that counts GETs per key and keys() listings. */
function kvStub(init = {}) {
  const kv = new Map(Object.entries(clone(init)));
  const gets = new Map();
  let lists = 0;
  const deps = {
    get: async (k) => { gets.set(k, (gets.get(k) ?? 0) + 1); return kv.has(k) ? clone(kv.get(k)) : null; },
    put: async (k, v) => { kv.set(k, clone(v)); },
    keys: async (p) => { lists++; return [...kv.keys()].filter((k) => k.startsWith(p)); },
  };
  return { kv, gets, deps, total: () => [...gets.values()].reduce((a, b) => a + b, 0), lists: () => lists };
}

const nowS = 1_800_000_000;
const G = 'prod';
const SRC = ['syslog:in_syslog', 'tcp:in_cef'];
// 10,000 entity rows over 2 sources (input ids with a third part map to the same source key).
const ents = Array.from({ length: 10_000 }, (_, i) => ({
  group: G, input: `${SRC[i % 2]}:conn${i % 7}`, asset: `host-${i}`, last_seen: nowS - 5, key_src: 'host',
}));
const configured = [{ group: G, input: SRC[0], watched: true }, { group: G, input: 'tcp:in_new', watched: false }];

let pass = 0;

// 1. loadKnown alone: 10,000 repeats of a source with no record cost one GET, not 10,000.
{
  const st = kvStub();
  const got = await S.loadKnown(ents.map((e) => ({ group: e.group, input: N.sourceKeyOf(e.input) })), st.deps);
  assert.deepEqual(got.senders, {});
  assert.equal(st.total(), 2, `loadKnown: one GET per missing source record (got ${st.total()})`);
  for (const s of SRC) assert.equal(st.gets.get(`${N.knownSendersKey(G, s)}/0`), 1, `${s}: read once`);
  const noSrc = await S.loadKnown([{ group: G, input: SRC[0] }], st.deps, { sources: false });
  assert.equal(noSrc.sources, undefined, 'sources: false skips the known/sources read');
  assert.equal(st.lists(), 1, 'sources: false lists no known/sources keys');
  pass++;
}

const fullDeps = (st, saves) => ({
  configured: async () => clone(configured),
  keyChanges: async () => ({}),
  load: (n, o) => S.loadKnown(n, st.deps, o),
  save: async (s) => { saves.push(s); },
});

// 2. Upgrade: no known/* record at all. The refresh reads 3 sender records (2 entity sources + 1 configured), once each.
{
  const st = kvStub();
  const saves = [];
  const out = await R.readNovelty([G], ents, nowS, fullDeps(st, saves));
  assert.equal(st.total(), 3, `upgrade refresh: 3 GETs for 3 sources (got ${st.total()})`);
  assert.equal(st.lists(), 1, 'known/sources listed once');
  assert.equal(saves.length, 1, 'the D7 seed is written');
  assert.ok(out.known.sources, 'seeded sources returned');
  pass++;
}

// 3. Later load: records exist, known/sources lists one more source with no row and no config entry.
//    Every record is read exactly once, and known/sources is read once (not twice).
{
  const rec = (names) => ({ v: 1, names, seededAtS: nowS - 86400 * 3, keySpec: 'host' });
  const init = {
    'known/sources/prod': { v: 1, seededAtS: nowS - 86400 * 3, items: [...SRC, 'tcp:in_new', 'udp:in_quiet'].map((input) => ({ group: G, input, knownAtS: nowS - 86400 * 3 })) },
  };
  for (const s of [...SRC, 'tcp:in_new', 'udp:in_quiet']) {
    for (const [i, p] of N.packKnownSenders(rec(['host-0', 'host-1'])).entries()) init[`${N.knownSendersKey(G, s)}/${i}`] = p;
  }
  const st = kvStub(init);
  const out = await R.readNovelty([G], ents, nowS, fullDeps(st, []));
  for (const [k, c] of st.gets) assert.equal(c, 1, `${k} read once (got ${c})`);
  assert.equal(st.gets.get('known/sources/prod'), 1, 'known/sources/prod read once');
  assert.equal(st.lists(), 1, 'known/sources listed once');
  assert.equal(st.total(), 5, `1 sources record + 4 sender records (got ${st.total()})`);
  assert.equal(Object.keys(out.known.senders).length, 4, 'the quiet known source\'s record is loaded too');
  assert.ok(out.known.senders[N.knownSendersKey(G, 'udp:in_quiet')], 'udp:in_quiet loaded by the second, senders-only read');
  pass++;
}

console.log(`test-novelty-reads: ${pass} passed`);
