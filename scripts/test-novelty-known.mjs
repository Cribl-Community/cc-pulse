// F8: what the setup final Deploy and a Sender keys apply write to known/* (src/lib/noveltyKnown.ts).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const build = async (src, tag) => {
  const out = join(root, `node_modules/.cache-pulse-test-novelty-known-${tag}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const K = await build('src/lib/noveltyKnown.ts', 'k');
const N = await build('src/lib/novelty.ts', 'n');
const L = await build('src/lib/noveltyLoad.ts', 'l');

const nowS = 1_800_000_000;
const ent = (input, asset, group = 'prod') => ({ group, input, asset, last_seen: nowS - 5, key_src: 'host' });
const ents = [ent('syslog:a:udp', 'h2'), ent('syslog:a:tcp', 'h1'), ent('syslog:a:udp', 'h1'), ent('syslog:b', 'x1'), ent('syslog:a', 'other', 'dmz')];

// Final Deploy: known/sources/<group> with the chosen sources, knownAtS set, no sender records.
{
  const chosen = K.chosenSources(['syslog:a:udp'], { 'syslog:a:tcp': 'host', 'http:c': 'ip' });
  assert.deepEqual(chosen, ['http:c', 'syslog:a'], 'chosen sources: route inputs and keyed sources, as source keys');
  const s = K.deployKnownSources('prod', chosen, nowS);
  assert.deepEqual(s, { v: 1, seededAtS: nowS, items: [
    { group: 'prod', input: 'http:c', knownAtS: nowS, deployedAtS: nowS }, { group: 'prod', input: 'syslog:a', knownAtS: nowS, deployedAtS: nowS }] });
  assert.ok(s.items.every((i) => i.ackedAtS === undefined && i.ackedBy === undefined), 'deploy does not acknowledge');
  assert.deepEqual(Object.keys(N.sourcesByGroup(s)), ['known/sources/prod'], 'one known/sources/<group> key');
  // The first state load then seeds the senders of those known sources (F7) and writes no sources record.
  const w = L.planLoad(ents, [], { sources: s, senders: {} }, {}, nowS + 60);
  assert.equal(w.sources, undefined);
  assert.deepEqual(w.senders[N.knownSendersKey('prod', 'syslog:a')].rec.names, ['h1', 'h2']);
}

// Deploy step: writes only known/sources/<group>, nothing under known/senders.
{
  const puts = [];
  const realFetch = globalThis.fetch;
  globalThis.window = { CRIBL_API_URL: 'http://org/api/v1', CRIBL_BASE_PATH: '/app-ui/x', location: { href: 'http://org/', origin: 'http://org' },
    addEventListener() {}, removeEventListener() {} };
  globalThis.fetch = async (url, init = {}) => {
    const m = (init.method ?? 'GET').toUpperCase();
    if (m === 'PUT') { puts.push({ key: String(url).replace(/^.*\/kvstore\//, ''), value: JSON.parse(String(init.body)) }); return new Response('{}', { status: 200 }); }
    return new Response('not found', { status: 404 });
  };
  try {
    const n = await K.markDeployedKnown('prod', ['syslog:a:udp'], nowS);
    assert.equal(n, 1);
    assert.deepEqual(puts.map((p) => p.key), ['known/sources/prod']);
    assert.deepEqual(puts[0].value.items, [{ group: 'prod', input: 'syslog:a', knownAtS: nowS, deployedAtS: nowS }]);

    // deployPlan(final) has the step, after keys-final and the deploy; a plain plan does not.
    const outD = join(root, 'node_modules/.cache-pulse-test-novelty-known-d.mjs');
    await esbuild.build({ entryPoints: [join(root, 'src/lib/deploy.ts')], bundle: true, format: 'esm', platform: 'node', outfile: outD, logLevel: 'silent',
      define: { 'import.meta.env.BASE_URL': '"/"', 'import.meta.env.DEV': 'false' } });
    const D = await import(outD);
    const S = (await build('src/lib/settings.ts', 's')).DEFAULT_SETTINGS;
    const plan = D.deployPlan('prod', ['syslog:a:udp'], S, { keys: { 'http:c': 'ip' } });
    const st = plan.find((x) => x.id === 'sources-known');
    assert.ok(st && st.needs.includes('keys-final') && st.needs.includes('deploy'));
    assert.equal(D.deployPlan('prod', [], S).some((x) => x.id === 'sources-known'), false, 'only the final Deploy marks sources known');
    puts.length = 0;
    assert.equal(await st.run(), '2 sources known');
    assert.deepEqual(puts.map((p) => p.key), ['known/sources/prod'], 'no known/senders yet, no other key');
    assert.deepEqual(puts[0].value.items.map((i) => i.input), ['http:c', 'syslog:a']);
    assert.ok(puts[0].value.items.every((i) => typeof i.knownAtS === 'number' && i.ackedAtS === undefined));
  } finally { globalThis.fetch = realFetch; }
}

// Key apply: a fresh record (new keySpec, current names, no off), the old names and off are dropped.
const known = { v: 1, seededAtS: 100, items: [{ group: 'prod', input: 'syslog:b', knownAtS: 100 }] };
{
  const p = K.keyApplyPlan('prod', 'syslog:a:udp', 'json:hostname', known, ents, 'ann', nowS);
  assert.equal(p.key, N.knownSendersKey('prod', 'syslog:a'));
  assert.deepEqual(p.rec, { v: 1, names: ['h1', 'h2'], seededAtS: nowS, keySpec: 'json:hostname' });
  assert.equal('off' in p.rec, false, 'no off flag');
  // Not in known/sources: acknowledged.
  assert.deepEqual(p.sources, { v: 1, seededAtS: 100, items: [{ group: 'prod', input: 'syslog:a', knownAtS: nowS, ackedAtS: nowS, ackedBy: 'ann' }] });
  const puts = K.replacePuts(p);
  assert.deepEqual(puts.map((x) => x.key), [`${p.key}/0`]);
  assert.ok(puts.every((x) => x.key.startsWith('known/senders/')));
  assert.deepEqual(N.unpackKnownSenders(puts.map((x) => x.value)), p.rec);
}
{
  // Already known: no sources write.
  const p = K.keyApplyPlan('prod', 'syslog:b', 'ip', known, ents, 'ann', nowS);
  assert.equal(p.sources, undefined);
  assert.deepEqual(p.rec.names, ['x1']);
  // Known in another group only: still new here.
  const other = { v: 1, seededAtS: 100, items: [{ group: 'dmz', input: 'syslog:a', knownAtS: 100 }] };
  const q = K.keyApplyPlan('prod', 'syslog:a', 'ip', other, ents, 'bob', nowS);
  assert.equal(q.sources.items[0].ackedBy, 'bob');
  assert.equal(q.sources.items[0].ackedAtS, nowS);
}
{
  // No known/sources yet (upgrade, not seeded): leave known/sources to the first-load seed; the record is still built.
  const p = K.keyApplyPlan('prod', 'syslog:a', 'host', undefined, ents, 'ann', nowS);
  assert.equal(p.sources, undefined);
  assert.deepEqual(p.rec, { v: 1, names: ['h1', 'h2'], seededAtS: nowS, keySpec: 'host' });
  // The seed then still runs (planLoad sees no sources) and merges with the record.
  const w = L.planLoad(ents, [], { sources: undefined, senders: { [p.key]: p.rec } }, {}, nowS);
  assert.ok(w.sources && w.sources.items.length === 3, 'every current source is seeded (prod a, prod b, dmz a)');
}
{
  // A big set is split in parts, part 0 last; the D9 flow clears the source row after the apply.
  const many = Array.from({ length: 3000 }, (_, i) => ent('syslog:z', `host-${String(i).padStart(5, '0')}-${'x'.repeat(20)}`));
  const p = K.keyApplyPlan('prod', 'syslog:z', 'host', known, many, 'ann', nowS);
  const puts = K.replacePuts(p);
  assert.ok(puts.length > 1 && puts.at(-1).key === `${p.key}/0`);
  assert.equal(N.unpackKnownSenders([...puts].sort((a, b) => Number(a.key.split('/').at(-1)) - Number(b.key.split('/').at(-1))).map((x) => x.value)).names.length, 3000);
  const merged = { ...known, items: [...known.items, ...p.sources.items] };
  const items = N.findNew(many, [], merged, { [p.key]: p.rec }, {}, nowS);
  assert.equal(items.filter((i) => i.input === 'syslog:z').length, 0, 'the acknowledged source row is cleared');
}
console.log('test-novelty-known: ok');
