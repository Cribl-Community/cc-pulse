// F3: seed, acknowledge, absorbRenames on scripts/fixtures/082/novelty.json.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-novelty-ack.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/novelty.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const n = await import(out);
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/082/novelty.json'), 'utf8'));
const { entities, configured, known, nowS, user } = fx;
const before = structuredClone({ entities, configured, known });

// seed then findNew
const s = n.seed(entities, configured, nowS);
assert.deepEqual(n.findNew(entities, configured, s.sources, s.senders, {}, nowS), []);
assert.equal(s.sources.seededAtS, nowS);

// acknowledge the expected items
const ack = n.acknowledge(fx.expect.acknowledge, known.sources, known.senders, entities, user, nowS);
const left = n.findNew(entities, configured, ack.sources, ack.senders, fx.keyChangedAtS.recent, nowS);
assert.deepEqual(left.map((x) => x.kind + ':' + x.input).sort(), fx.expect.afterAcknowledge.map((x) => x.kind + ':' + x.input).sort());
const it = ack.sources.items.find((i) => i.input === 'syslog:in_syslog_new');
assert.equal(it.ackedBy, user);
assert.equal(it.ackedAtS, nowS);
assert.equal(ack.senders[n.knownSendersKey('prod', 'syslog:in_syslog_new')].names.length, 40);

// burst
const burst = fx.expect.afterAcknowledge.find((x) => x.kind === 'burst');
const a2 = n.acknowledge([burst], ack.sources, ack.senders, entities, user, nowS);
const l2 = n.findNew(entities, configured, a2.sources, a2.senders, fx.keyChangedAtS.recent, nowS);
assert.deepEqual(l2.map((x) => x.kind), ['source', 'over-cap']);

// over-cap
const over = fx.expect.afterAcknowledge.find((x) => x.kind === 'over-cap');
const a3 = n.acknowledge([over], ack.sources, ack.senders, entities, user, nowS);
const rec = a3.senders[n.knownSendersKey('prod', 'tcp:in_tcp_big')];
assert.equal(rec.off, true);
assert.ok(rec.names.length <= n.KNOWN_MAX);
const l3 = n.findNew(entities, configured, a3.sources, a3.senders, fx.keyChangedAtS.recent, nowS);
assert.deepEqual(l3.map((x) => x.kind), ['source', 'burst']);

// absorbRenames
const kc = fx.expect.absorb.key;
const rc = known.senders[kc];
const ents = entities.filter((e) => n.sourceKeyOf(e.input) === 'syslog:in_syslog_kc');
const inG = n.absorbRenames(rc, ents, fx.keyChangedAtS.recent[kc], nowS);
assert.deepEqual(inG.names, [...new Set([...rc.names, ...ents.map((e) => e.asset)])].sort());
for (const a of fx.expect.absorb.recentAdds) assert.ok(inG.names.includes(a));
const outG = n.absorbRenames(rc, ents, fx.keyChangedAtS.old[kc], nowS);
assert.deepEqual(outG, rc);

// no mutation
assert.deepEqual({ entities, configured, known }, before);
console.log('novelty-ack ok');
