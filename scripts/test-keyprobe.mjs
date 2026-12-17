// Spec 080 F1: keyProbe.ts constants, rules, vars, queries, listenReady.
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log(`FAIL ${m}`); } };

const src = readFileSync(join(root, 'src/lib/keyProbe.ts'), 'utf8');
ok(!/from 'react'|from "react"|\/api['"]/.test(src), 'no react or api import');

const esbuild = await import('esbuild');
const out = join(root, 'node_modules/.cache-pulse-test-keyprobe.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/keyProbe.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: out, logLevel: 'silent' });
const P = await import(out);
const iout = join(root, 'node_modules/.cache-pulse-test-keyprobe-identity.mjs');
await esbuild.build({ entryPoints: [join(root, 'src/lib/identity.ts')], bundle: true, format: 'esm', platform: 'neutral', outfile: iout, logLevel: 'silent' });
const I = await import(iout);

ok(P.PROBE_DEFAULT_MIN === 5 && P.PROBE_EXTEND_MIN === 10 && P.PROBE_MAX_MIN === 60 && P.PROBE_SLOT_S === 60
  && P.PROBE_RULES_MAX === 20 && P.PROBE_NEXT_MIN === 2 && P.PROBE_REFRESH_S === 60, 'constants');

const r1 = P.probeRules('csv:2 | ip');
ok(r1[0] === 'csv:2', 'user rule first');
ok([...I.AUTO, 'json:host', 'json:hostname', 'json:host.name'].every((r) => r1.includes(r)), 'auto chain + json rules present');
ok(new Set(r1).size === r1.length && r1.length <= 20, 'no duplicates, ≤ 20');
ok(!P.probeRules('kv:devname | regex:dev=(\\S+)').some((r) => r.startsWith('regex:')), 'regex dropped');
const r3 = P.probeRules(Array.from({ length: 25 }, (_, i) => `field:f${i}`).join(' | '));
ok(r3.length === 20 && r3.every((r) => r.startsWith('field:f')), '25 user segments → 20 user rules');

ok(P.probeVars(1000, 90, []).PULSE_PROBE_UNTIL === 4600 && P.probeVars(1000, 5, []).PULSE_PROBE_UNTIL === 1300, 'probeVars until');
ok(JSON.stringify(P.probeVars(1, 5, ['csv:2']).PULSE_PROBE_RULES) === JSON.stringify(P.probeRules(['csv:2'])), 'probeVars rules');

const qs = [
  [P.probeQuery('ds', 100, 400), 'pulse.keyprobe'],
  [P.probeTotalsQuery('ds', 100, 400), 'pulse.heartbeat'],
  [P.examplesQuery('ds', 'syslog:x', 'ip', 100, 400), 'pulse.keyprobe'],
  [P.probeSamplesQuery('ds', 'syslog:x', 100, 400), 'pulse.keysample'],
];
for (const [s, m] of qs) {
  ok(s.includes('dataset="ds"') && s.includes(m) && s.includes('100') && s.includes('400') && !/eventstats|\bsort\b/.test(s), `query ${m}`);
}

// Two sources each (listenReady merges rows of one worker_group/input, so each total names its own source).
const tot = (input, slots) => ({ worker_group: 'g', input, events: 1, slots, asset_src: 'ip' });
const t1 = [tot('a', 1), tot('b', 3)], t2 = [tot('a', 2), tot('b', 5)];
ok(!P.listenReady(0, 119, t1) && P.listenReady(0, 120, t1) && P.listenReady(0, 60, t2), 'listenReady');

if (fail) process.exit(1);
console.log('keyprobe: ok');
