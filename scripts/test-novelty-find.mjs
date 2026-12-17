// F2: findNew on scripts/fixtures/082/novelty.json.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-novelty-find.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/novelty.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const n = await import(out);
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/082/novelty.json'), 'utf8'));
const { entities, configured, known, nowS } = fx;
const before = structuredClone({ entities, configured, known, kc: fx.keyChangedAtS });

const canon = (x) => JSON.stringify(Object.entries(x).sort());
const same = (got, want) => {
  assert.equal(got.length, want.length, `length ${got.length} vs ${want.length}`);
  assert.deepEqual(got.map(canon).sort(), want.map(canon).sort());
};
const got = n.findNew(entities, configured, known.sources, known.senders, fx.keyChangedAtS.recent, nowS);
same(got, fx.expect.findNew);
const snd = got.filter((x) => x.kind === 'sender');
assert.ok(got.slice(0, got.length - snd.length).every((x) => x.kind !== 'sender'));
assert.ok(got.slice(-snd.length).every((x) => x.kind === 'sender'));
assert.equal(got.findIndex((x) => x.kind !== 'source') , got.filter((x) => x.kind === 'source').length);

const old = n.findNew(entities, configured, known.sources, known.senders, fx.keyChangedAtS.old, nowS);
same(old, fx.expect.findNewKeyChangedOld);
assert.ok(!got.some((x) => x.input === 'syslog:in_syslog_kc'));
assert.ok(old.some((x) => x.input === 'syslog:in_syslog_kc'));

assert.deepEqual(n.findNew(entities, configured, undefined, {}, {}, nowS), []);
assert.ok(isDeepStrictEqual({ entities, configured, known, kc: fx.keyChangedAtS }, before));
console.log('novelty-find ok');
