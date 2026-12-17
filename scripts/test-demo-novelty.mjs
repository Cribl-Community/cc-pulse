// F11: demo mode's novelty: 1 source, 3 senders, 1 burst; acknowledging in demo is in-memory only.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esbuild = await import('esbuild');
async function load(src, name) {
  const out = join(root, `node_modules/.cache-pulse-test-demo-novelty-${name}.mjs`);
  await esbuild.build({ entryPoints: [join(root, src)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
}
const demo = await load('src/lib/demo.ts', 'demo');
const nov = await load('src/lib/noveltyLoad.ts', 'load');
const novelty = await load('src/lib/novelty.ts', 'nov');

const ents = demo.entities().map((r) => ({ group: r.worker_group, input: r.input, asset: r.asset, last_seen: r.last_seen, key_src: r.key_src }));
const nowS = Math.floor(Date.now() / 1000);
const known = demo.noveltyKnown();
const items = novelty.findNew(ents, [], known.sources, known.senders, {}, nowS);
const count = (k) => items.filter((i) => i.kind === k).length;
assert.equal(count('source'), 1);
assert.equal(count('sender'), 3);
assert.equal(count('burst'), 1);
assert.equal(items.length, 5);

const plan = nov.planAck(items, known, ents, 'demo', nowS);
assert.equal(novelty.findNew(ents, [], plan.next.sources, plan.next.senders, {}, nowS).length, 0);
const one = nov.planAck(items.filter((i) => i.kind === 'sender'), known, ents, 'demo', nowS);
assert.equal(novelty.findNew(ents, [], one.next.sources, one.next.senders, {}, nowS).length, 2);

const hook = readFileSync(join(root, 'src/hooks/useNovelty.ts'), 'utf8');
assert.ok(/if \(!demo\) await saveKnown/.test(hook), 'demo acknowledge does not save');
assert.ok(/if \(!demo\) await saveUndo\(/.test(hook) && !/kvPut/.test(hook), 'demo undo does not write (and Undo never uses a raw kvPut)');
console.log('ok demo novelty');
