// Spec 090 F1: key totals from the probe (keyTotalsQuery, split, merge, sourceKeys, listenReady).
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } };

const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-keytotals.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/keyProbe.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const P = await import(out);
const fx = JSON.parse(readFileSync(join(root, 'scripts/fixtures/090/probe-hourly.json'), 'utf8'));

const q = P.keyTotalsQuery('ds', 100, 200);
ok(q === `dataset="ds" _metric=="pulse.keytotal" | where _time >= 100 and _time < 200
| extend slot = bin(_time, 60)
| summarize events=sum(_value), slots=dcount(slot) by worker_group, input`, 'keyTotalsQuery text');
for (const withNames of [true, false]) {
  const l = P.listenQuery('ds', 100, 200, true, withNames);
  ok(l.includes('part="keytotals"') && l.includes(q), `listenQuery keytotals (names ${withNames})`);
}

const sp = P.splitListenRows(fx.rows);
ok(sp.keyTotals.length === 3 && sp.rows.length > 0 && sp.totals.length > 0 && sp.names.length > 0, 'split parts');
const sk = P.sourceKeys(sp.rows, sp.totals, fx.keys['04-2025'], sp.names, true, { keyTotals: sp.keyTotals });
const pan = sk.find((s) => s.input.includes('datagen_pan_pack'));
ok(pan && pan.events === 2420 && pan.slots === 6 && pan.counted === 'probe', 'pan counted by probe');
const sys = pan?.options.find((o) => o.rule === 'syslog');
ok(sys && sys.matched === 1 && sys.perSlot > 0, 'syslog matched 100%');
const old = sk.find((s) => s.worker_group === 'wg-old');
const oldT = sp.totals.find((t) => t.worker_group === 'wg-old');
ok(old && old.counted === 'heartbeat' && old.events === oldT.events && old.slots === oldT.slots, 'wg-old heartbeat');

const only = P.mergeTotals([], [{ worker_group: 'g', input: 'i', events: 5, slots: 3 }]);
ok(only.length === 1 && only[0].asset_src === '' && only[0].srcs.length === 0 && only[0].counted === 'probe', 'key-total-only source');

const hb = [{ worker_group: 'g', input: 'i', events: 1, slots: 1, asset_src: 'host' }];
ok(!P.listenReady(0, 60, hb), 'not ready on heartbeat alone');
ok(P.listenReady(0, 60, hb, [{ worker_group: 'g', input: 'i', events: 100, slots: 2 }]), 'ready with key totals');

if (fail) process.exit(1);
console.log('ok test-keytotals');
