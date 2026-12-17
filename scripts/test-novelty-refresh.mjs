// R1: the novelty state is read again on every refresh, not once per session (src/lib/noveltyRefresh.ts and the
// useNovelty effect). A source added to config, another user's acknowledgement, an applied key (names replaced, grace)
// all show at the next read; Pulse's own known/* writes outside the hook trigger a read at once.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const build = async (src, tag) => {
  const out = join(root, `node_modules/.cache-pulse-test-novelty-refresh-${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const R = await build('src/lib/noveltyRefresh.ts', 'r');
const N = await build('src/lib/novelty.ts', 'n');

const nowS = 1_800_000_000;
const ent = (input, asset) => ({ group: 'prod', input, asset, last_seen: nowS - 5, key_src: 'host' });
const kA = N.knownSendersKey('prod', 'syslog:a');

// An in-memory KV and config behind the stub deps.
const kv = {
  sources: { v: 1, seededAtS: nowS - 86400 * 3, items: [{ group: 'prod', input: 'syslog:a', knownAtS: nowS - 86400 * 3 }] },
  senders: { [kA]: { v: 1, names: ['h1', 'h2'], seededAtS: nowS - 86400 * 3, keySpec: 'auto' } },
};
let config = [{ group: 'prod', input: 'syslog:a', watched: true }];
let keyChanges = {};
let saves = 0;
let configReads = 0;
const clone = (x) => JSON.parse(JSON.stringify(x));
const deps = {
  configured: async () => { configReads++; return clone(config); },
  keyChanges: async () => clone(keyChanges),
  load: async (needed) => {
    const senders = {};
    for (const n of needed) { const k = N.knownSendersKey(n.group, n.input); if (kv.senders[k]) senders[k] = clone(kv.senders[k]); }
    return { sources: clone(kv.sources), senders };
  },
  save: async (s) => {
    saves++;
    for (const [k, w] of Object.entries(s.senders)) kv.senders[k] = clone(w.rec);
    if (s.sources) kv.sources = clone(s.sources);
  },
};
const newItems = (st, ents, t = nowS) => N.findNew(ents, st.configured, st.known.sources, st.known.senders, st.changed, t);

let ents = [ent('syslog:a', 'h1'), ent('syslog:a', 'h2')];

// Refresh 1: everything known, nothing new, nothing written.
let st = await R.readNovelty(['prod'], ents, nowS, deps);
assert.deepEqual(newItems(st, ents), [], 'refresh 1: nothing new');
assert.equal(saves, 0, 'refresh 1: nothing written');

// A source added to config with no heartbeats (Not watched) shows at the next refresh (AC8: within one refresh).
config = [...config, { group: 'prod', input: 'tcp:in_new', watched: false }];
st = await R.readNovelty(['prod'], ents, nowS + 60, deps);
let items = newItems(st, ents, nowS + 60);
assert.equal(items.length, 1, `refresh 2: the configured source is new (got ${JSON.stringify(items)})`);
assert.equal(items[0].kind, 'source');
assert.equal(configReads, 2, 'each refresh asks the (TTL-cached) config listing again');

// Another user acknowledges it in KV: the next refresh no longer lists it.
kv.sources.items.push({ group: 'prod', input: 'tcp:in_new', knownAtS: nowS + 70, ackedAtS: nowS + 70, ackedBy: 'other' });
st = await R.readNovelty(['prod'], ents, nowS + 120, deps);
assert.deepEqual(newItems(st, ents, nowS + 120), [], 'refresh 3: another user\'s acknowledgement is seen');

// A key applied in the session: the record is replaced with the new names and a key change is recorded.
kv.senders[kA] = { v: 1, names: ['n1'], seededAtS: nowS + 130, keySpec: 'host' };
keyChanges = { 'syslog:a': { input: 'syslog:a', spec: 'host', prev: 'auto', atS: nowS + 130 } };
ents = [ent('syslog:a', 'n1'), ent('syslog:a', 'n2')];
const before = saves;
st = await R.readNovelty(['prod'], ents, nowS + 180, deps);
assert.equal(st.changed[kA], nowS + 130, 'refresh 4: the key change (grace) is read');
assert.deepEqual(newItems(st, ents, nowS + 180), [], 'refresh 4: the renamed senders are not new, inside the grace');
assert.ok(saves > before, 'refresh 4: the rename is absorbed (written)');
assert.deepEqual(kv.senders[kA].names, ['n1', 'n2'], 'the replaced record gets the new name, not the old ones back');
assert.deepEqual(st.known.senders[kA].names, ['n1', 'n2'], 'the state holds the replaced names');

// A failed known/* read throws (the hook keeps what it shows and writes nothing).
await assert.rejects(R.readNovelty(['prod'], ents, nowS, { ...deps, load: async () => { throw new Error('503'); } }));

// The known/* signal: subscribers run on knownChanged, and stop after teardown.
let fired = 0;
const off = R.onKnownChanged(() => { fired++; });
R.knownChanged();
off();
R.knownChanged();
assert.equal(fired, 1, 'onKnownChanged fires once, then is torn down');

// The hook re-reads on every refresh and on the signal, not once per session.
const hook = readFileSync(join(root, 'src/hooks/useNovelty.ts'), 'utf8');
assert.ok(!/entityRows\.length > 0\]/.test(hook), 'the load effect is not keyed on entityRows.length > 0');
assert.ok(/\[demo, groupKey, ents, written\]/.test(hook), 'the load effect re-runs on each refresh (ents) and after known/* writes (written)');
assert.ok(/onKnownChanged\(/.test(hook) && /readNovelty\(/.test(hook), 'the hook subscribes to known/* writes and reads with readNovelty');
assert.ok(/gen\.current\+\+/.test(hook) && /gen\.current !== g0/.test(hook), 'a read that overlaps an acknowledge / Undo is read again');
const nk = readFileSync(join(root, 'src/lib/noveltyKnown.ts'), 'utf8');
const body = (name) => nk.slice(nk.indexOf(`export async function ${name}`)).split(/\nexport /)[0];
assert.ok(/knownChanged\(\)/.test(body('markKeyApplied')), 'markKeyApplied signals the open novelty pass');
assert.ok(/knownChanged\(\)/.test(body('markDeployedKnown')), 'markDeployedKnown signals the open novelty pass');

console.log('novelty refresh: ok');
