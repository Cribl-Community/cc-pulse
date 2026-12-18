// Spec 090 F4: KeyOption.measured, tableOptions, nothingLine, NOT_MEASURED.
import { readFileSync } from 'node:fs';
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
const K = await build('src/lib/keysStep.ts', 'measured-k');
const P = await build('src/lib/keyProbe.ts', 'measured-p');

const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/090/probe-hourly.json'), 'utf8'));
const sp = P.splitListenRows(fx.rows);
const keys = K.currentBySource(fx.keys);
const run = (extra) => P.sourceKeys(sp.rows, sp.totals, keys, sp.names, true, { keyTotals: sp.keyTotals, ...extra });
const sk = run({ probed: fx.window.rules });
const S = (l, i) => l.find((s) => s.input === i);
const CUS = 'syslog:in_custom', WEIRD = 'datagen:pulse-lab-srcpack.in_weird_dg', PAN = 'datagen:pack-sec-src-pan-datagen.datagen_pan_pack';
const cus = S(sk, CUS);
const dev = cus.options.find((o) => o.rule === 'kv:devid');
ok(dev?.measured === false && cus.recommended !== 'kv:devid', 'kv:devid unmeasured, not recommended');
ok(K.tableOptions(cus).some((o) => o.rule === 'kv:devid'), 'kv:devid in table');
ok(!K.nothingLine(cus)?.shown.includes('kv:devid'), 'kv:devid not in nothingLine');
const w = S(sk, WEIRD);
const jo = w.options.find((o) => o.rule === 'json:origin.node');
ok(jo?.measured && jo.senders === 12 && w.recommended === 'json:origin.node', 'json:origin.node measured and recommended');
const picked = run({ probed: fx.window.rules, picks: { [`04-2025/${PAN}`]: 'json:x' } });
const pan = S(picked, PAN);
ok(pan.options.some((o) => o.rule === 'json:x' && !o.measured) && K.tableOptions(pan, 'json:x').some((o) => o.rule === 'json:x'), 'pick becomes an option');
ok(!(K.nothingLine(pan, 'json:x')?.shown ?? []).includes('json:x'), 'nothingLine leaves out the pick');
ok(run({}).every((s) => s.options.every((o) => o.measured === true)), 'no rules: all measured');
ok(K.NOT_MEASURED === 'Not measured yet. Listen 10 min more measures it.', 'NOT_MEASURED');
const src = readFileSync(join(root, 'src/components/SetupKeys.tsx'), 'utf8');
ok(/tableOptions\(/.test(src) && /nothingLine\(/.test(src) && /NOT_MEASURED/.test(src), 'SetupKeys uses them');

if (fail) process.exit(1);
