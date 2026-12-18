// Spec 090 F2: countNote and the demo keyTotals.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } };

const esbuild = await import('esbuild');
const build = async (entry, name) => {
  const out = join(root, `node_modules/.cache-pulse-test-${name}.mjs`);
  await esbuild.build({ entryPoints: [join(root, entry)], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
  return import(out);
};
const K = await build('src/lib/keysStep.ts', 'countnote-k');
const P = await build('src/lib/keyProbe.ts', 'countnote-p');
const D = await build('src/lib/demo.ts', 'countnote-d');

const hb = { worker_group: 'wg-prod', counted: 'heartbeat' };
ok(K.countNote(hb, 3600) === 'Counts on wg-prod are approximate: its heartbeat is every 60 min, so Pulse sees fewer events than it heard. Listening again installs pack 1.6.0, which counts every event.', 'text at 3600');
ok(K.countNote(hb, 60) === '', 'empty at 60');
ok(K.countNote({ ...hb, counted: 'probe' }, 3600) === '', 'empty for probe');

const r = D.probeResult();
const inputs = new Set(r.totals.map((t) => t.input));
ok(inputs.size > 0 && [...inputs].every((i) => r.keyTotals.some((k) => k.input === i)), 'keyTotals cover every demo source');
const s = P.sourceKeys(r.rows, r.totals, {}, r.names, true, { keyTotals: r.keyTotals });
ok(s.length > 0 && s.every((x) => x.counted === 'probe'), 'demo sources counted by probe');

if (fail) process.exit(1);
console.log('test-countnote ok');
