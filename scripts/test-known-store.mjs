// F6 (spec 082 D6/D10): the KV known/* store, read and written in parts with a re-read merge (T0-2).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-known-store.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/knownStore.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const outN = join(root, 'node_modules/.cache-pulse-test-known-store-novelty.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/novelty.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: outN, logLevel: 'silent' });
const s = await import(out);
const n = await import(outN);
let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

const MAX = 40000;
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
/** In-memory KV: records every GET and PUT in order, rejects a PUT body over 40,000 bytes. */
function stub(init = {}) {
  const kv = new Map(Object.entries(clone(init)));
  const log = [];
  const hooks = { onGet: null, onPut: null };
  const deps = {
    get: async (k) => {
      log.push(['GET', k]);
      if (hooks.onGet) await hooks.onGet(k, kv, log);
      return kv.has(k) ? clone(kv.get(k)) : null;
    },
    put: async (k, v) => {
      const body = JSON.stringify(v);
      if (new TextEncoder().encode(body).length > MAX) throw new Error(`body over ${MAX} bytes for ${k}`);
      log.push(['PUT', k, body.length]);
      kv.set(k, JSON.parse(body));
      if (hooks.onPut) await hooks.onPut(k, kv, log);
    },
    keys: async (p) => [...kv.keys()].filter((k) => k.startsWith(p)),
  };
  return { kv, log, hooks, deps, puts: () => log.filter((l) => l[0] === 'PUT').map((l) => l[1]) };
}
const names = (count, pre = 'host') => Array.from({ length: count }, (_, i) => `${pre}-${String(i).padStart(5, '0')}.very-long-domain-name.example.internal`);
const rec = (ns, extra = {}) => ({ v: 1, names: [...ns].sort(), seededAtS: 1000, keySpec: 'host', ...extra });
const G = 'prod', IN = 'syslog:in_syslog';
const BASE = n.knownSendersKey(G, IN);
const store = (r) => Object.fromEntries(n.packKnownSenders(r).map((p, i) => [`${BASE}/${i}`, p]));

await t('AC1: loading multi-part sender records returns the same KnownSenders; a missing part = no record', async () => {
  const r = rec(names(5000));
  const init = store(r);
  assert.ok(Object.keys(init).length > 2, 'the record spans several parts');
  const st = stub({ ...init, 'known/sources/prod': { v: 1, seededAtS: 5, items: [{ group: 'prod', input: IN, knownAtS: 5 }] },
    'known/sources/dev': { v: 1, seededAtS: 3, items: [{ group: 'dev', input: 'tcp:in_b', knownAtS: 3 }] } });
  const got = await s.loadKnown([{ group: G, input: IN }, { group: 'dev', input: 'tcp:in_b' }], st.deps);
  assert.deepEqual(got.senders[BASE], r);
  assert.equal(Object.keys(got.senders).length, 1, 'no record for dev/tcp:in_b');
  assert.equal(got.sources.items.length, 2, 'every known/sources/<group> merged');
  assert.equal(got.sources.seededAtS, 3);
  assert.deepEqual(st.puts(), [], 'loading writes nothing');

  const broken = { ...init };
  delete broken[`${BASE}/1`];
  const got2 = await s.loadKnown([{ group: G, input: IN }], stub(broken).deps);
  assert.equal(got2.senders[BASE], undefined, 'a record with a missing part is absent');
  assert.equal((await s.loadKnown([], stub({}).deps)).sources, undefined, 'no known/sources yet');
});

await t('AC2: a 5,000-name record PUTs parts 1..n before part 0, every body <= 40,000 bytes', async () => {
  const st = stub();
  const r = rec(names(5000));
  await s.saveKnownSenders(G, IN, r, st.deps);
  const puts = st.puts();
  const count = n.packKnownSenders(r).length;
  assert.ok(count > 2);
  assert.deepEqual(puts, [...Array.from({ length: count - 1 }, (_, i) => `${BASE}/${i + 1}`), `${BASE}/0`]);
  for (const l of st.log.filter((x) => x[0] === 'PUT')) assert.ok(l[2] <= MAX);
  assert.deepEqual((await s.loadKnown([{ group: G, input: IN }], st.deps)).senders[BASE], r);
});

await t('AC3: every PUT is preceded by a re-read; a concurrent name added mid-write is kept', async () => {
  const old = rec(['a-old-1', 'a-old-2']);
  const st = stub(store(old));
  const r = rec(names(5000));
  let injected = false;
  st.hooks.onPut = async (k, kv) => {
    if (injected) return;
    injected = true; // another user writes their record after our first PUT
    kv.set(`${BASE}/0`, { ...old, names: ['a-old-1', 'a-old-2', 'zz-other-user'], parts: 1 });
  };
  const written = await s.saveKnownSenders(G, IN, r, st.deps);
  assert.ok(written.names.includes('zz-other-user'));
  // Each PUT directly follows a re-read of the record (the last GET before it is of this record).
  st.log.forEach((l, i) => { if (l[0] === 'PUT') assert.equal(st.log[i - 1][0], 'GET'); });
  const got = (await s.loadKnown([{ group: G, input: IN }], st.deps)).senders[BASE];
  for (const nm of ['a-old-1', 'a-old-2', 'zz-other-user', ...r.names]) assert.ok(got.names.includes(nm), nm);
  assert.equal(st.puts().at(-1), `${BASE}/0`, 'part 0 last');
});

await t('AC3: a concurrent source from another user is kept', async () => {
  const st = stub({ 'known/sources/prod': { v: 1, seededAtS: 5, items: [{ group: 'prod', input: 'tcp:in_a', knownAtS: 5 }] } });
  let gets = 0;
  st.hooks.onGet = async (k, kv) => {
    if (k !== 'known/sources/prod' || ++gets !== 2) return;
    // Another user acknowledges a source between our first read and the re-read right before the PUT.
    const cur = kv.get(k);
    kv.set(k, { ...cur, items: [...cur.items, { group: 'prod', input: 'tcp:in_other', knownAtS: 7, ackedAtS: 7, ackedBy: 'bob' }] });
  };
  const next = { v: 1, seededAtS: 9, items: [{ group: 'prod', input: 'tcp:in_mine', knownAtS: 9, ackedAtS: 9, ackedBy: 'ann' },
    { group: 'prod', input: 'tcp:in_a', knownAtS: 9 }] };
  await s.saveKnownSources(next, st.deps);
  const v = st.kv.get('known/sources/prod');
  const by = Object.fromEntries(v.items.map((i) => [i.input, i]));
  assert.deepEqual(Object.keys(by).sort(), ['tcp:in_a', 'tcp:in_mine', 'tcp:in_other']);
  assert.equal(by['tcp:in_other'].ackedBy, 'bob');
  assert.equal(by['tcp:in_a'].knownAtS, 5, 'earliest knownAtS kept');
  assert.equal(v.seededAtS, 5);
});

await t('AC4: known/sources written one per group; every key written starts with known/', async () => {
  const st = stub();
  await s.saveKnownSources({ v: 1, seededAtS: 1, items: [
    { group: 'g1', input: 'tcp:a', knownAtS: 1 }, { group: 'g2', input: 'tcp:b', knownAtS: 1 }, { group: 'g1', input: 'tcp:c', knownAtS: 1 },
  ] }, st.deps);
  assert.deepEqual(st.puts().sort(), ['known/sources/g1', 'known/sources/g2']);
  assert.deepEqual(st.kv.get('known/sources/g1').items.map((i) => i.input).sort(), ['tcp:a', 'tcp:c']);
  assert.deepEqual(st.kv.get('known/sources/g2').items.map((i) => i.input), ['tcp:b']);
  await s.saveKnown({ sources: { v: 1, seededAtS: 1, items: [{ group: G, input: IN, knownAtS: 1 }] },
    senders: { [BASE]: { group: G, input: IN, rec: rec(names(3000)) } } }, st.deps);
  for (const k of st.puts()) assert.ok(k.startsWith('known/'), k);
  assert.equal(st.puts().at(-1), 'known/sources/prod', 'sources written after their senders');
});

await t('a failing re-read writes nothing (senders and sources)', async () => {
  const st = stub(store(rec(['x'])));
  st.deps.get = async () => { throw new Error('KV read failed (503)'); };
  await assert.rejects(s.saveKnownSenders(G, IN, rec(names(5000)), st.deps));
  await assert.rejects(s.saveKnownSources({ v: 1, seededAtS: 1, items: [{ group: 'g1', input: 'tcp:a', knownAtS: 1 }, { group: 'g2', input: 'tcp:b', knownAtS: 1 }] }, st.deps));
  assert.deepEqual(st.puts(), []);
  // Sources: a failure on the second group's read still writes nothing.
  const st2 = stub();
  const get = st2.deps.get;
  st2.deps.get = async (k) => { if (k === 'known/sources/g2') throw new Error('500'); return get(k); };
  await assert.rejects(s.saveKnownSources({ v: 1, seededAtS: 1, items: [{ group: 'g1', input: 'tcp:a', knownAtS: 1 }, { group: 'g2', input: 'tcp:b', knownAtS: 1 }] }, st2.deps));
  assert.deepEqual(st2.puts(), []);
});

await t('a record with a missing part is merged, not overwritten, on write', async () => {
  const old = rec(names(5000, 'old'));
  const init = store(old);
  const keepParts = n.packKnownSenders(old);
  delete init[`${BASE}/1`];
  const st = stub(init);
  await s.saveKnownSenders(G, IN, rec(['new-one']), st.deps);
  const got = (await s.loadKnown([{ group: G, input: IN }], st.deps)).senders[BASE];
  assert.ok(got.names.includes('new-one'));
  for (const nm of keepParts[0].names) assert.ok(got.names.includes(nm), 'part 0 names kept');
  for (const nm of keepParts[2].names) assert.ok(got.names.includes(nm), 'part 2 names kept');
});

await t('default deps: kvGetStrict is null only on 404 and throws on other failures; no PUT then', async () => {
  globalThis.window = { CRIBL_API_URL: '/api/v1' };
  const calls = [];
  let mode = 'fail';
  globalThis.fetch = async (url, init = {}) => {
    calls.push([init.method ?? 'GET', String(url)]);
    if ((init.method ?? 'GET') === 'GET') {
      if (mode === 'fail') return new Response('boom', { status: 503 });
      return new Response('not found', { status: 404 });
    }
    return new Response('', { status: 200 });
  };
  await assert.rejects(s.saveKnownSenders(G, IN, rec(['a']), {}));
  await assert.rejects(s.saveKnownSources({ v: 1, seededAtS: 1, items: [{ group: 'g1', input: 'tcp:a', knownAtS: 1 }] }));
  assert.equal(calls.filter((c) => c[0] === 'PUT').length, 0, 'a 503 re-read writes nothing');
  globalThis.fetch = async (url) => { calls.push(['GET', String(url)]); throw new TypeError('network down'); };
  await assert.rejects(s.saveKnownSenders(G, IN, rec(['a'])));
  mode = 'missing';
  globalThis.fetch = async (url, init = {}) => {
    calls.push([init.method ?? 'GET', String(url)]);
    return (init.method ?? 'GET') === 'GET' ? new Response('', { status: 404 }) : new Response('', { status: 200 });
  };
  await s.saveKnownSenders(G, IN, rec(['a']));
  const puts = calls.filter((c) => c[0] === 'PUT').map((c) => c[1]);
  assert.deepEqual(puts, [`/api/v1/kvstore/${BASE}/0`], 'a missing key (404) is absent and the write goes ahead');
});

console.log(process.exitCode ? 'known-store: FAILED' : `known-store: ${pass} passed`);
