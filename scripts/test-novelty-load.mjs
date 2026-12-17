// F7: the pure on-load / acknowledge / undo decisions behind src/hooks/useNovelty.ts.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-novelty-load.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/noveltyLoad.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const L = await import(out);
const n = await import((await esbuild.build({ entryPoints: [join(root, 'src/lib/novelty.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: join(root, 'node_modules/.cache-pulse-test-novelty-load2.mjs'), logLevel: 'silent' }), join(root, 'node_modules/.cache-pulse-test-novelty-load2.mjs')));

const nowS = 1_800_000_000;
const ent = (input, asset) => ({ group: 'prod', input, asset, last_seen: nowS - 5, key_src: 'host' });
const ents = [ent('syslog:a', 'h1'), ent('syslog:a', 'h2'), ent('syslog:b', 'x1')];
const cfg = [{ group: 'prod', input: 'syslog:a', watched: true }];

// no known/sources: full seed
const w0 = L.planLoad(ents, cfg, { sources: undefined, senders: {} }, {}, nowS);
assert.ok(w0.sources);
assert.equal(w0.sources.items.length, 2);
assert.deepEqual(w0.senders[n.knownSendersKey('prod', 'syslog:a')].rec.names, ['h1', 'h2']);
assert.deepEqual(n.findNew(ents, cfg, w0.sources, Object.fromEntries(Object.entries(w0.senders).map(([k, v]) => [k, v.rec])), {}, nowS), []);

// everything known, outside grace: no write
const known = { sources: w0.sources, senders: Object.fromEntries(Object.entries(w0.senders).map(([k, v]) => [k, v.rec])) };
const kA = n.knownSendersKey('prod', 'syslog:a');
assert.equal(L.planLoad(ents, cfg, known, {}, nowS), undefined);
assert.equal(L.planLoad(ents, cfg, known, { [kA]: nowS - 86400 - 1 }, nowS), undefined);

// known source without senders record: seeds that record only
const partial = { sources: known.sources, senders: { [kA]: known.senders[kA] } };
const w1 = L.planLoad(ents, cfg, partial, {}, nowS);
assert.equal(w1.sources, undefined);
assert.deepEqual(Object.keys(w1.senders), [n.knownSendersKey('prod', 'syslog:b')]);

// grace window: absorbRenames writes only when names were added
assert.equal(L.planLoad(ents, cfg, known, { [kA]: nowS - 100 }, nowS), undefined);
const renamed = [...ents, ent('syslog:a', 'h1-new')];
const w2 = L.planLoad(renamed, cfg, known, { [kA]: nowS - 100 }, nowS);
assert.deepEqual(Object.keys(w2.senders), [kA]);
assert.deepEqual(w2.senders[kA].rec.names, ['h1', 'h1-new', 'h2']);

// acknowledge: ackedBy is the username, only known/* keys, undo within 10 s
const items = n.findNew(renamed, cfg, known.sources, known.senders, {}, nowS);
assert.deepEqual(items.map((i) => i.kind), ['sender']);
const plan = L.planAck(items, known, renamed, 'alice', nowS);
assert.deepEqual(Object.keys(plan.write.senders), [kA]);
assert.ok(plan.write.senders[kA].rec.names.includes('h1-new'));
const srcItem = [{ kind: 'source', group: 'prod', input: 'syslog:c', lastSeenS: 0, watched: true, senders: 0 }];
const plan2 = L.planAck(srcItem, known, renamed, 'alice', nowS);
const c = plan2.write.sources.items.find((i) => i.input === 'syslog:c');
assert.equal(c.ackedBy, 'alice');
assert.equal(c.ackedAtS, nowS);
const puts = L.planUndo(plan, nowS, nowS + 10);
assert.ok(puts.length > 0 && puts.every((p) => p.key.startsWith('known/')));
assert.equal(puts[puts.length - 1].key, kA + '/0');
assert.deepEqual(puts[puts.length - 1].value.names, ['h1', 'h2']);
assert.deepEqual(L.planUndo(plan, nowS, nowS + 11), []);
const back = { sources: plan.next.sources, senders: { ...plan.next.senders, ...plan.prev.senders } };
assert.equal(n.findNew(renamed, cfg, back.sources, back.senders, {}, nowS).length, 1);
console.log('novelty-load: ok');
