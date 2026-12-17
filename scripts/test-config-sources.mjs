// F5 (spec 082 D4): configured sources of watched groups, watched marking, 10-min in-memory cache.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-config-sources.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/configSources.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const c = await import(out);
const N = 'src/lib/configSources.ts';
let pass = 0;
const t = async (name, fn) => { try { await fn(); pass++; } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

const YES = [{ id: 'to-group', filter: 'true', targetContext: 'group' }];
const NO = [{ id: 'stay', filter: 'true', output: 'default' }];
const groupInputs = {
  g1: [
    { id: 'in_a:udp', type: 'syslog' }, // syslog:in_a:udp -> syslog:in_a
    { id: 'in_b', type: 'tcp' },
    { id: 'in_c', type: 'http', disabled: true },
    { id: 'CriblMetrics', type: 'criblmetrics' },
  ],
  g2: [{ id: 'in_x', type: 'tcp' }, { id: 'in_y', type: 'tcp' }],
};
const packs = { g1: [{ id: 'cribl-pulse' }, { id: 'packA' }, { id: 'packB' }], g2: [] };
const packInputs = { 'g1/packA': [{ id: 'p1', type: 'tcp' }], 'g1/packB': [{ id: 'p2', type: 'http' }], 'g1/cribl-pulse': [{ id: 'z', type: 'tcp' }] };
const packRoutes = { 'g1/packA': YES, 'g1/packB': NO, 'g1/cribl-pulse': YES };
const chosenBy = { g1: undefined, g2: ['tcp:in_x'] };

function stub(clock) {
  const calls = { inputs: 0, packs: 0, packInputs: 0, packRoutes: 0, chosen: 0 };
  const deps = {
    inputs: async (g) => { calls.inputs++; return groupInputs[g]; },
    packs: async (g) => { calls.packs++; return packs[g]; },
    packInputs: async (g, p) => { calls.packInputs++; return packInputs[`${g}/${p}`]; },
    packRoutes: async (g, p) => { calls.packRoutes++; return packRoutes[`${g}/${p}`]; },
    chosen: async (g) => { calls.chosen++; return chosenBy[g]; },
    nowS: () => clock.now,
  };
  return { deps, calls };
}

const sort = (a) => [...a].sort((x, y) => `${x.group}|${x.input}`.localeCompare(`${y.group}|${y.input}`));
const EXPECT = sort([
  { group: 'g1', input: 'syslog:in_a', watched: true },
  { group: 'g1', input: 'tcp:in_b', watched: true },
  { group: 'g1', input: 'tcp:packA.p1', watched: true, pack: 'packA' },
  { group: 'g1', input: 'http:packB.p2', watched: false, pack: 'packB' },
  { group: 'g2', input: 'tcp:in_x', watched: true },
  { group: 'g2', input: 'tcp:in_y', watched: false },
]);

await t('configuredFor maps group and pack inputs', () => {
  const got = c.configuredFor({ group: 'g1', inputs: groupInputs.g1, packs: [
    { pack: 'packA', inputs: packInputs['g1/packA'], routes: YES },
    { pack: 'packB', inputs: packInputs['g1/packB'], routes: NO },
    { pack: 'cribl-pulse', inputs: packInputs['g1/cribl-pulse'], routes: YES },
  ] });
  assert.deepEqual(sort(got), EXPECT.filter((x) => x.group === 'g1'));
  // sourceKeyOf normalisation on the input side: no raw `:udp` key leaks out.
  assert.ok(!got.some((x) => x.input === 'syslog:in_a:udp'));
});

await t('chosen-sources route: outside the list is watched:false (exact, suffix and normalised chosen ids)', () => {
  const inputs = [{ id: 'in_a:udp', type: 'syslog' }, { id: 'in_b', type: 'tcp' }, { id: 'in_bb', type: 'tcp' }];
  const got = c.configuredFor({ group: 'g', inputs, packs: [{ pack: 'packA', inputs: [{ id: 'p1', type: 'tcp' }, { id: 'p9', type: 'tcp' }], routes: YES }],
    chosen: ['syslog:in_a', 'tcp:in_b', 'tcp:packA.p1'] });
  const w = Object.fromEntries(got.map((x) => [x.input, x.watched]));
  assert.deepEqual(w, { 'syslog:in_a': true, 'tcp:in_b': true, 'tcp:in_bb': false, 'tcp:packA.p1': true, 'tcp:packA.p9': false });
  // A chosen id recorded with a suffix still covers the normalised source.
  assert.equal(c.configuredFor({ group: 'g', inputs: [{ id: 'in_a:udp', type: 'syslog' }], packs: [], chosen: ['syslog:in_a:udp'] })[0].watched, true);
  // [] = every source.
  assert.ok(c.configuredFor({ group: 'g', inputs, packs: [], chosen: [] }).every((x) => x.watched));
});

await t('a pack source with reach no is watched:false even when chosen; old Stream makes every pack source no', () => {
  const got = c.configuredFor({ group: 'g', inputs: [], packs: [{ pack: 'packB', inputs: [{ id: 'p2', type: 'http' }], routes: NO }], chosen: ['http:packB.p2'] });
  assert.deepEqual(got, [{ group: 'g', input: 'http:packB.p2', watched: false, pack: 'packB' }]);
  const old = c.configuredFor({ group: 'g', inputs: [], packs: [{ pack: 'packA', inputs: [{ id: 'p1', type: 'tcp' }], routes: YES }], version: '4.16.0' });
  assert.equal(old[0].watched, false);
});

await t('loadConfigured: stubbed listings, chosen route from the loader, cache for CONFIG_TTL_S', async () => {
  c.clearConfigCache();
  const clock = { now: 1_000_000 };
  const { deps, calls } = stub(clock);
  const first = await c.loadConfigured(['g1', 'g2'], deps);
  assert.deepEqual(sort(first), EXPECT);
  assert.equal(first.find((x) => x.input === 'tcp:in_y').watched, false, 'outside the chosen route, through the loader');
  assert.deepEqual(calls, { inputs: 2, packs: 2, packInputs: 2, packRoutes: 2, chosen: 2 }, 'cribl-pulse is never read');
  clock.now += 599;
  assert.deepEqual(sort(await c.loadConfigured(['g1', 'g2'], deps)), EXPECT);
  assert.deepEqual(calls, { inputs: 2, packs: 2, packInputs: 2, packRoutes: 2, chosen: 2 }, 'no refetch within 600 s');
  clock.now += 2; // 601 s after the first read
  await c.loadConfigured(['g1', 'g2'], deps);
  assert.deepEqual(calls, { inputs: 4, packs: 4, packInputs: 4, packRoutes: 4, chosen: 4 }, 'refetch after the TTL');
});

await t('loadConfigured: per-group cache, failures not cached', async () => {
  c.clearConfigCache();
  const clock = { now: 5_000 };
  const { deps, calls } = stub(clock);
  await c.loadConfigured(['g2'], deps);
  await c.loadConfigured(['g1', 'g2'], deps);
  assert.equal(calls.inputs, 2, 'g2 from cache, g1 read once');
  c.clearConfigCache();
  let fail = true;
  const flaky = { ...deps, inputs: async (g) => { calls.inputs++; if (fail) throw new Error('500'); return groupInputs[g]; } };
  assert.deepEqual(await c.loadConfigured(['g2'], flaky), []);
  fail = false;
  assert.equal((await c.loadConfigured(['g2'], flaky)).length, 2, 'a failed read is retried');
  let packFail = true;
  const flakyPack = { ...deps, packRoutes: async (g, p) => { if (packFail) throw new Error('403'); return packRoutes[`${g}/${p}`]; } };
  c.clearConfigCache();
  const partial = await c.loadConfigured(['g1'], flakyPack);
  assert.deepEqual(partial.map((x) => x.input).sort(), ['syslog:in_a', 'tcp:in_b']);
  packFail = false;
  assert.equal((await c.loadConfigured(['g1'], flakyPack)).length, 4, 'a partial read is not cached');
});

await t('source: no browser storage; GETs only; the default deps read deployments/<g> and the existing list helpers', () => {
  const src = readFileSync(join(root, N), 'utf8');
  assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src));
  assert.ok(!/method:\s*'(POST|PUT|PATCH|DELETE)'|kvPut|\bapi\(/.test(src));
  for (const s of ['listInputs', 'listPacks', 'listPackInputs', 'listPackRoutes', 'kvGet', 'deployments/${g}']) assert.ok(src.includes(s), s);
  assert.equal(c.CONFIG_TTL_S ?? 600, 600);
});

console.log(`test-config-sources: ${pass} passed${process.exitCode ? ', some FAILED' : ''}`);
